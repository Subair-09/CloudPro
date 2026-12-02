from collections import defaultdict
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from ..core.config import get_settings
from ..core.logging_config import platform_logger, redact_sensitive_text
from ..models.platform import AllowedInstanceType, InfraRequest, InfraResource
from ..schemas.monitoring import (
    CostOverviewResponse,
    ResourceCostItem,
    ServiceCostBreakdown,
)
from .aws_monitoring_service import get_or_create_monitoring_config

EBS_GP3_USD_PER_GB_MONTH = 0.08
S3_STANDARD_USD_PER_GB_MONTH = 0.023
RDS_GP3_USD_PER_GB_MONTH = 0.115


def _estimate_resource_monthly_usd(
    db: Session,
    req: InfraRequest,
) -> float:
    """Estimate monthly cost strictly from configured SKU rates and standard storage pricing."""
    cfg = req.resource_config or {}
    if req.resource_type == "EC2":
        sku = cfg.get("instanceType", "")
        storage_gb = float(cfg.get("storageSizeGb", 0))
        pol = db.query(AllowedInstanceType).filter(AllowedInstanceType.instance_type == sku).first()
        compute = (pol.estimated_hourly_usd * 730.0) if pol else 0.0
        return round(compute + storage_gb * EBS_GP3_USD_PER_GB_MONTH, 2)

    if req.resource_type == "RDS":
        sku = cfg.get("instanceSize", "")
        storage_gb = float(cfg.get("storageSizeGb", 0))
        pol = db.query(AllowedInstanceType).filter(AllowedInstanceType.instance_type == sku).first()
        compute = (pol.estimated_hourly_usd * 730.0) if pol else 0.0
        return round(compute + storage_gb * RDS_GP3_USD_PER_GB_MONTH, 2)

    storage_gb = float(cfg.get("storageRequirementGb", 0))
    return round(storage_gb * S3_STANDARD_USD_PER_GB_MONTH, 2)


def get_cost_overview(
    db: Session,
    *,
    owner_id: str | None = None,
    ce_client=None,
) -> CostOverviewResponse:
    settings = get_settings()
    mon_cfg = get_or_create_monitoring_config(db)

    res_query = db.query(InfraResource)
    if owner_id:
        res_query = res_query.filter(InfraResource.owner_id == owner_id)
    resources = res_query.all()

    by_service_est: dict[str, float] = defaultdict(float)
    by_env_est: dict[str, float] = defaultdict(float)
    resource_items: list[ResourceCostItem] = []

    for res in resources:
        req = db.query(InfraRequest).filter(InfraRequest.id == res.request_id).first()
        est = _estimate_resource_monthly_usd(db, req) if req else 0.0
        by_service_est[res.resource_type] += est
        by_env_est[res.environment] += est
        resource_items.append(
            ResourceCostItem(
                resourceId=res.id,
                resourceName=res.resource_name,
                resourceType=res.resource_type,
                environment=res.environment,
                estimatedMonthlyUsd=est,
                source="ESTIMATE",
            )
        )

    total_est = round(sum(item.estimatedMonthlyUsd for item in resource_items), 2)

    actual_billed: float | None = None
    by_service_actual: list[ServiceCostBreakdown] = []
    monthly_trend: list[ServiceCostBreakdown] = []
    ce_active = (settings.cost_explorer_enabled and settings.aws_monitoring_enabled) or (
        ce_client is not None
    )

    if ce_active and owner_id is None:
        try:
            if ce_client is None:
                import boto3

                ce_client = boto3.client("ce", region_name="us-east-1")

            now = datetime.now(timezone.utc)
            start_of_month = now.replace(day=1).strftime("%Y-%m-%d")
            end_date = now.strftime("%Y-%m-%d")
            if start_of_month == end_date:
                end_date = (now + timedelta(days=1)).strftime("%Y-%m-%d")

            resp = ce_client.get_cost_and_usage(
                TimePeriod={"Start": start_of_month, "End": end_date},
                Granularity="MONTHLY",
                Metrics=["UnblendedCost"],
                GroupBy=[{"Type": "DIMENSION", "Key": "SERVICE"}],
            )
            running_total = 0.0
            for period in resp.get("ResultsByTime", []):
                period_total = 0.0
                for grp in period.get("Groups", []):
                    svc = grp["Keys"][0]
                    amt = round(float(grp["Metrics"]["UnblendedCost"]["Amount"]), 2)
                    period_total += amt
                    by_service_actual.append(
                        ServiceCostBreakdown(
                            label=svc,
                            amountUsd=amt,
                            source="AWS_COST_EXPLORER",
                        )
                    )
                running_total += period_total
                monthly_trend.append(
                    ServiceCostBreakdown(
                        label=period["TimePeriod"]["Start"][:7],
                        amountUsd=round(period_total, 2),
                        source="AWS_COST_EXPLORER",
                    )
                )
            actual_billed = round(running_total, 2)
        except Exception as exc:
            platform_logger.warning(
                "AWS Cost Explorer query failed",
                extra={"error_details": redact_sensitive_text(str(exc))},
            )

    by_service = (
        by_service_actual
        if by_service_actual
        else [
            ServiceCostBreakdown(label=k, amountUsd=round(v, 2), source="ESTIMATE")
            for k, v in sorted(by_service_est.items())
        ]
    )
    by_env = [
        ServiceCostBreakdown(label=k, amountUsd=round(v, 2), source="ESTIMATE")
        for k, v in sorted(by_env_est.items())
    ]

    effective_total = actual_billed if actual_billed is not None else total_est
    budget_pct = (
        round((effective_total / mon_cfg.monthly_budget_usd) * 100.0, 1)
        if mon_cfg.monthly_budget_usd > 0
        else 0.0
    )

    notice = (
        "Actual billed figures come from AWS Cost Explorer (billing data may lag 24h and requires Cost Allocation Tags: Environment, Platform, Application). "
        if actual_billed is not None
        else "Showing Estimated Monthly Cost derived from configured SKU rates and provisioned resource sizes. Enable COST_EXPLORER_ENABLED=true with AWS Billing permissions and Cost Allocation Tags for actual AWS Cost Explorer data."
    )

    return CostOverviewResponse(
        costExplorerEnabled=ce_active and actual_billed is not None,
        actualBilledUsd=actual_billed,
        estimatedMonthlyUsd=total_est,
        monthlyBudgetUsd=mon_cfg.monthly_budget_usd,
        budgetUsagePct=budget_pct,
        billingNotice=notice,
        byService=by_service,
        byEnvironment=by_env,
        byResource=resource_items,
        monthlyTrend=monthly_trend,
    )
