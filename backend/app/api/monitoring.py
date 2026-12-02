from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from ..api.health import (
    check_redis_health,
    check_terraform_health,
    check_worker_health,
)
from ..core.database import check_database_health, get_db
from ..models.platform import (
    AuditLog,
    InfraRequest,
    InfraResource,
    MonitoringAlert,
    ProvisioningDeployment,
    User,
)
from ..schemas.monitoring import (
    AdminMonitoringOverview,
    CostOverviewResponse,
    DeveloperMonitoringOverview,
    DeveloperUsageSummary,
    MonitoringAlertResponse,
    MonitoringConfigSchema,
    ResourceMetricSnapshot,
    SecurityOverviewResponse,
    SystemHealthSummary,
    UpdateMonitoringConfigPayload,
)
from ..services.auth_service import get_current_user, require_admin, require_developer
from ..services.aws_monitoring_service import (
    collect_resource_metrics,
    get_or_create_monitoring_config,
    to_alert_response,
    to_config_schema,
    update_monitoring_config,
)
from ..services.cost_governance_service import get_cost_overview
from ..services.security_compliance_service import (
    get_security_overview,
    run_security_compliance_scan,
)

router = APIRouter(prefix="/api/monitoring", tags=["Monitoring & Governance"])


def _get_system_health() -> SystemHealthSummary:
    db_ok, db_state = check_database_health()
    redis_ok, redis_state = check_redis_health()
    return SystemHealthSummary(
        apiStatus="healthy" if (db_ok and redis_ok) else "degraded",
        databaseStatus=db_state,
        redisStatus=redis_state,
        workerStatus=check_worker_health(),
        terraformStatus=check_terraform_health(),
    )


@router.get("/developer/overview", response_model=DeveloperMonitoringOverview)
def developer_monitoring_overview(
    current_user: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> DeveloperMonitoringOverview:
    my_resources = (
        db.query(InfraResource)
        .filter(InfraResource.owner_id == current_user.id)
        .order_by(InfraResource.created_at.desc())
        .all()
    )
    snapshots = [collect_resource_metrics(db, res) for res in my_resources]
    alerts = (
        db.query(MonitoringAlert)
        .filter(
            (MonitoringAlert.owner_id == current_user.id)
            | (MonitoringAlert.owner_id.is_(None))
        )
        .order_by(MonitoringAlert.triggered_at.desc())
        .limit(10)
        .all()
    )
    costs = get_cost_overview(db, owner_id=current_user.id)

    return DeveloperMonitoringOverview(
        health=_get_system_health(),
        resources=snapshots,
        recentAlerts=[to_alert_response(a) for a in alerts],
        estimatedMonthlyCostUsd=costs.estimatedMonthlyUsd,
        costNotice=costs.billingNotice,
    )


@router.get("/resources/{resource_id}", response_model=ResourceMetricSnapshot)
def resource_monitoring_detail(
    resource_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResourceMetricSnapshot:
    resource = db.query(InfraResource).filter(InfraResource.id == resource_id).first()
    if not resource:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Resource '{resource_id}' not found.",
        )
    if current_user.role != "admin" and resource.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to inspect another developer's resource.",
        )
    return collect_resource_metrics(db, resource)


@router.get("/admin/overview", response_model=AdminMonitoringOverview)
def admin_monitoring_overview(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminMonitoringOverview:
    resources = (
        db.query(InfraResource)
        .order_by(InfraResource.created_at.desc())
        .limit(50)
        .all()
    )
    snapshots = [collect_resource_metrics(db, r) for r in resources]
    alerts = (
        db.query(MonitoringAlert)
        .order_by(MonitoringAlert.triggered_at.desc())
        .limit(25)
        .all()
    )
    open_alerts = sum(1 for a in alerts if a.status == "OPEN")

    deployments = db.query(ProvisioningDeployment).all()
    finished = [
        d for d in deployments if d.terraform_status in {"DEPLOYED", "FAILED"}
    ]
    deployed_count = sum(1 for d in finished if d.terraform_status == "DEPLOYED")
    success_rate = (
        round((deployed_count / len(finished)) * 100.0, 1) if finished else 100.0
    )

    sec = get_security_overview(db)
    costs = get_cost_overview(db)
    policy_violations = (
        db.query(AuditLog)
        .filter(AuditLog.action.in_(["REQUEST_REJECTED", "DEPLOYMENT_FAILED"]))
        .count()
    )

    devs = db.query(User).filter(User.role == "developer").all()
    all_reqs = db.query(InfraRequest).all()
    all_res = db.query(InfraResource).all()
    usage = [
        DeveloperUsageSummary(
            developerId=d.id,
            developerName=d.full_name,
            team=d.team,
            requestsCount=sum(1 for r in all_reqs if r.developer_id == d.id),
            resourcesCount=sum(1 for r in all_res if r.owner_id == d.id),
        )
        for d in devs
    ]

    return AdminMonitoringOverview(
        health=_get_system_health(),
        totalResources=len(all_res),
        deploymentSuccessRatePct=success_rate,
        activeAlertsCount=open_alerts,
        securityWarningsCount=sec.warningChecks + sec.attentionRequired,
        estimatedMonthlyCostUsd=costs.estimatedMonthlyUsd,
        actualBilledUsd=costs.actualBilledUsd,
        policyViolationsCount=policy_violations,
        resources=snapshots,
        alerts=[to_alert_response(a) for a in alerts],
        developerUsage=usage,
    )


@router.get("/alerts", response_model=list[MonitoringAlertResponse])
def list_alerts(
    status_filter: str | None = Query(default=None, alias="status"),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[MonitoringAlertResponse]:
    query = db.query(MonitoringAlert)
    if status_filter:
        query = query.filter(MonitoringAlert.status == status_filter.upper())
    rows = query.order_by(MonitoringAlert.triggered_at.desc()).limit(100).all()
    return [to_alert_response(r) for r in rows]


@router.patch("/alerts/{alert_id}/acknowledge", response_model=MonitoringAlertResponse)
def acknowledge_alert(
    alert_id: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MonitoringAlertResponse:
    alert = db.query(MonitoringAlert).filter(MonitoringAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    alert.status = "ACKNOWLEDGED"
    db.add(
        AuditLog(
            user_id=admin_user.id,
            actor_name=admin_user.full_name,
            actor_role=admin_user.role,
            action="ALERT_ACKNOWLEDGED",
            target=alert.id,
            description=f"Acknowledged alert: {alert.title}",
            severity="info",
        )
    )
    db.commit()
    db.refresh(alert)
    return to_alert_response(alert)


@router.patch("/alerts/{alert_id}/resolve", response_model=MonitoringAlertResponse)
def resolve_alert(
    alert_id: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MonitoringAlertResponse:
    alert = db.query(MonitoringAlert).filter(MonitoringAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    alert.status = "RESOLVED"
    alert.resolved_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            user_id=admin_user.id,
            actor_name=admin_user.full_name,
            actor_role=admin_user.role,
            action="ALERT_RESOLVED",
            target=alert.id,
            description=f"Resolved alert: {alert.title}",
            severity="info",
        )
    )
    db.commit()
    db.refresh(alert)
    return to_alert_response(alert)


@router.get("/config", response_model=MonitoringConfigSchema)
def get_monitoring_config(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MonitoringConfigSchema:
    return to_config_schema(get_or_create_monitoring_config(db))


@router.patch("/config", response_model=MonitoringConfigSchema)
def patch_monitoring_config(
    payload: UpdateMonitoringConfigPayload,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MonitoringConfigSchema:
    updated = update_monitoring_config(db, payload)
    db.add(
        AuditLog(
            user_id=admin_user.id,
            actor_name=admin_user.full_name,
            actor_role=admin_user.role,
            action="MONITORING_CONFIG_UPDATED",
            target="monitoring_configurations",
            description="Updated alert thresholds and notification preferences.",
            severity="info",
        )
    )
    db.commit()
    return updated


@router.get("/costs", response_model=CostOverviewResponse)
def admin_cost_overview(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CostOverviewResponse:
    return get_cost_overview(db)


@router.get("/security", response_model=SecurityOverviewResponse)
def admin_security_overview(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SecurityOverviewResponse:
    return get_security_overview(db)


@router.post("/security/scan", response_model=SecurityOverviewResponse)
def admin_run_security_scan(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SecurityOverviewResponse:
    res = run_security_compliance_scan(db)
    db.add(
        AuditLog(
            user_id=admin_user.id,
            actor_name=admin_user.full_name,
            actor_role=admin_user.role,
            action="SECURITY_SCAN_EXECUTED",
            target="infrastructure_resources",
            description=f"Scanned {res.totalResourcesChecked} resource checks ({res.passingChecks} passing, {res.warningChecks} warnings).",
            severity="info",
        )
    )
    db.commit()
    return res
