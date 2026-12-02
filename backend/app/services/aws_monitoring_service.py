from datetime import datetime, timedelta, timezone
from uuid import uuid4
from sqlalchemy.orm import Session, joinedload
from ..core.config import get_settings
from ..core.logging_config import platform_logger, redact_sensitive_text
from ..models.platform import AuditLog, InfraResource, MonitoringAlert, MonitoringConfig, User
from ..schemas.admin import AwsSyncResponse, InfraResourceResponse
from ..schemas.monitoring import (
    MetricPoint,
    MonitoringAlertResponse,
    MonitoringConfigSchema,
    ResourceMetricSnapshot,
    UpdateMonitoringConfigPayload,
)


def get_or_create_monitoring_config(db: Session) -> MonitoringConfig:
    cfg = db.query(MonitoringConfig).filter(MonitoringConfig.id == "default").first()
    if not cfg:
        settings = get_settings()
        cfg = MonitoringConfig(
            id="default",
            cpu_high_threshold_pct=80.0,
            rds_cpu_high_threshold_pct=80.0,
            rds_free_storage_min_gb=10.0,
            monthly_budget_usd=settings.monthly_budget_limit_usd,
            alert_email_enabled=bool(settings.sns_alert_topic_arn),
            sns_topic_arn=settings.sns_alert_topic_arn,
            notification_recipients=[],
            cloudwatch_agent_enabled=False,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def to_config_schema(cfg: MonitoringConfig) -> MonitoringConfigSchema:
    return MonitoringConfigSchema(
        cpuHighThresholdPct=cfg.cpu_high_threshold_pct,
        rdsCpuHighThresholdPct=cfg.rds_cpu_high_threshold_pct,
        rdsFreeStorageMinGb=cfg.rds_free_storage_min_gb,
        monthlyBudgetUsd=cfg.monthly_budget_usd,
        alertEmailEnabled=cfg.alert_email_enabled,
        snsTopicArn=cfg.sns_topic_arn,
        notificationRecipients=cfg.notification_recipients or [],
        cloudwatchAgentEnabled=cfg.cloudwatch_agent_enabled,
    )


def update_monitoring_config(
    db: Session,
    payload: UpdateMonitoringConfigPayload,
) -> MonitoringConfigSchema:
    cfg = get_or_create_monitoring_config(db)
    if payload.cpuHighThresholdPct is not None:
        cfg.cpu_high_threshold_pct = payload.cpuHighThresholdPct
    if payload.rdsCpuHighThresholdPct is not None:
        cfg.rds_cpu_high_threshold_pct = payload.rdsCpuHighThresholdPct
    if payload.rdsFreeStorageMinGb is not None:
        cfg.rds_free_storage_min_gb = payload.rdsFreeStorageMinGb
    if payload.monthlyBudgetUsd is not None:
        cfg.monthly_budget_usd = payload.monthlyBudgetUsd
    if payload.alertEmailEnabled is not None:
        cfg.alert_email_enabled = payload.alertEmailEnabled
    if payload.snsTopicArn is not None:
        cfg.sns_topic_arn = payload.snsTopicArn.strip()
    if payload.notificationRecipients is not None:
        cfg.notification_recipients = [str(e).lower() for e in payload.notificationRecipients]
    if payload.cloudwatchAgentEnabled is not None:
        cfg.cloudwatch_agent_enabled = payload.cloudwatchAgentEnabled

    db.commit()
    db.refresh(cfg)
    return to_config_schema(cfg)


def publish_sns_notification(cfg: MonitoringConfig, subject: str, message: str) -> bool:
    """Publish alert notification to configured Amazon SNS topic without logging secrets."""
    settings = get_settings()
    topic_arn = cfg.sns_topic_arn or settings.sns_alert_topic_arn
    if not (cfg.alert_email_enabled and topic_arn and settings.aws_monitoring_enabled):
        return False
    try:
        import boto3

        sns = boto3.client("sns", region_name=settings.aws_default_region)
        sns.publish(
            TopicArn=topic_arn,
            Subject=subject[:100],
            Message=redact_sensitive_text(message),
        )
        return True
    except Exception as exc:
        platform_logger.warning(
            "SNS publish failed",
            extra={"error_details": redact_sensitive_text(str(exc))},
        )
        return False


def create_alert(
    db: Session,
    *,
    source: str,
    severity: str,
    title: str,
    message: str,
    resource_id: str | None = None,
    resource_name: str = "Platform",
    environment: str = "Platform",
    owner_id: str | None = None,
) -> MonitoringAlert:
    alert = MonitoringAlert(
        id=f"alrt-{uuid4().hex[:10]}",
        source=source,
        severity=severity,
        resource_id=resource_id,
        resource_name=resource_name,
        environment=environment,
        owner_id=owner_id,
        title=title,
        message=redact_sensitive_text(message),
        status="OPEN",
        triggered_at=datetime.now(timezone.utc),
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)

    cfg = get_or_create_monitoring_config(db)
    publish_sns_notification(cfg, f"[CloudPro {severity.upper()}] {title}", message)
    return alert


def to_alert_response(alert: MonitoringAlert) -> MonitoringAlertResponse:
    return MonitoringAlertResponse(
        id=alert.id,
        source=alert.source,
        severity=alert.severity,  # type: ignore[arg-type]
        resourceId=alert.resource_id,
        resourceName=alert.resource_name,
        environment=alert.environment,
        ownerId=alert.owner_id,
        title=alert.title,
        message=alert.message,
        status=alert.status,  # type: ignore[arg-type]
        triggeredAt=alert.triggered_at,
        resolvedAt=alert.resolved_at,
    )


def _fetch_cloudwatch_metric_stat(
    cw_client,
    *,
    namespace: str,
    metric_name: str,
    dimensions: list[dict[str, str]],
    stat: str = "Average",
    period_seconds: int = 300,
    lookback_minutes: int = 60,
) -> list[MetricPoint]:
    end = datetime.now(timezone.utc)
    start = end - timedelta(minutes=lookback_minutes)
    resp = cw_client.get_metric_statistics(
        Namespace=namespace,
        MetricName=metric_name,
        Dimensions=dimensions,
        StartTime=start,
        EndTime=end,
        Period=period_seconds,
        Statistics=[stat],
    )
    datapoints = sorted(resp.get("Datapoints", []), key=lambda d: d["Timestamp"])
    return [
        MetricPoint(
            timestamp=dp["Timestamp"].isoformat(),
            value=round(float(dp.get(stat, 0.0)), 2),
        )
        for dp in datapoints
    ]


def collect_resource_metrics(
    db: Session,
    resource: InfraResource,
    *,
    cw_client=None,
) -> ResourceMetricSnapshot:
    """Collect real CloudWatch metrics for EC2/RDS/S3 when AWS monitoring is enabled; never invent metrics."""
    settings = get_settings()
    cfg = get_or_create_monitoring_config(db)

    if not settings.aws_monitoring_enabled and cw_client is None:
        return ResourceMetricSnapshot(
            resourceId=resource.id,
            requestId=resource.request_id,
            resourceName=resource.resource_name,
            resourceType=resource.resource_type,  # type: ignore[arg-type]
            environment=resource.environment,
            region=resource.aws_region,
            resourceStatus=resource.resource_status,
            dataSource="AWS_NOT_CONFIGURED",
            availabilityNote=(
                "AWS CloudWatch telemetry is not enabled (AWS_MONITORING_ENABLED=false). "
                "Configure IAM CloudWatch permissions to view live metrics."
            ),
        )

    try:
        if cw_client is None:
            import boto3

            cw_client = boto3.client("cloudwatch", region_name=resource.aws_region)

        if resource.resource_type == "EC2":
            dims = [{"Name": "InstanceId", "Value": resource.aws_resource_identifier}]
            cpu_series = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/EC2", metric_name="CPUUtilization", dimensions=dims
            )
            net_in = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/EC2", metric_name="NetworkIn", dimensions=dims, stat="Sum"
            )
            net_out = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/EC2", metric_name="NetworkOut", dimensions=dims, stat="Sum"
            )
            status_pts = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/EC2", metric_name="StatusCheckFailed", dimensions=dims, stat="Maximum"
            )
            mem_pts: list[MetricPoint] = []
            disk_pts: list[MetricPoint] = []
            if cfg.cloudwatch_agent_enabled:
                mem_pts = _fetch_cloudwatch_metric_stat(
                    cw_client,
                    namespace=settings.cloudwatch_agent_namespace,
                    metric_name="mem_used_percent",
                    dimensions=dims,
                )
                disk_pts = _fetch_cloudwatch_metric_stat(
                    cw_client,
                    namespace=settings.cloudwatch_agent_namespace,
                    metric_name="disk_used_percent",
                    dimensions=dims,
                )

            latest_cpu = cpu_series[-1].value if cpu_series else None
            status_failed = status_pts[-1].value if status_pts else None
            uptime_hrs = round(
                max(0.0, (datetime.now(timezone.utc) - resource.created_at.replace(tzinfo=timezone.utc)).total_seconds() / 3600),
                1,
            )

            return ResourceMetricSnapshot(
                resourceId=resource.id,
                requestId=resource.request_id,
                resourceName=resource.resource_name,
                resourceType="EC2",
                environment=resource.environment,
                region=resource.aws_region,
                resourceStatus=resource.resource_status,
                dataSource="AWS_CLOUDWATCH",
                availabilityNote=(
                    "Live AWS/EC2 metrics loaded"
                    + (" (including CWAgent memory/disk)." if cfg.cloudwatch_agent_enabled else " (enable CloudWatch Agent for memory/disk).")
                ),
                cpuUtilizationPct=latest_cpu,
                memoryUtilizationPct=mem_pts[-1].value if mem_pts else None,
                diskUsedPct=disk_pts[-1].value if disk_pts else None,
                networkInBytes=net_in[-1].value if net_in else None,
                networkOutBytes=net_out[-1].value if net_out else None,
                statusCheckPassed=(status_failed == 0) if status_failed is not None else None,
                uptimeHours=uptime_hrs,
                cpuSeries=cpu_series,
            )

        if resource.resource_type == "RDS":
            dims = [{"Name": "DBInstanceIdentifier", "Value": resource.aws_resource_identifier}]
            cpu_series = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/RDS", metric_name="CPUUtilization", dimensions=dims
            )
            conns = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/RDS", metric_name="DatabaseConnections", dimensions=dims
            )
            free_bytes = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/RDS", metric_name="FreeStorageSpace", dimensions=dims
            )
            read_iops = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/RDS", metric_name="ReadIOPS", dimensions=dims
            )
            write_iops = _fetch_cloudwatch_metric_stat(
                cw_client, namespace="AWS/RDS", metric_name="WriteIOPS", dimensions=dims
            )
            free_gb = round(free_bytes[-1].value / (1024**3), 2) if free_bytes else None

            return ResourceMetricSnapshot(
                resourceId=resource.id,
                requestId=resource.request_id,
                resourceName=resource.resource_name,
                resourceType="RDS",
                environment=resource.environment,
                region=resource.aws_region,
                resourceStatus=resource.resource_status,
                dataSource="AWS_CLOUDWATCH",
                availabilityNote="Live AWS/RDS telemetry loaded.",
                cpuUtilizationPct=cpu_series[-1].value if cpu_series else None,
                dbConnections=conns[-1].value if conns else None,
                freeStorageGb=free_gb,
                readIops=read_iops[-1].value if read_iops else None,
                writeIops=write_iops[-1].value if write_iops else None,
                cpuSeries=cpu_series,
            )

        # S3 daily storage metrics
        s3_dims = [
            {"Name": "BucketName", "Value": resource.resource_name},
            {"Name": "StorageType", "Value": "StandardStorage"},
        ]
        size_pts = _fetch_cloudwatch_metric_stat(
            cw_client,
            namespace="AWS/S3",
            metric_name="BucketSizeBytes",
            dimensions=s3_dims,
            period_seconds=86400,
            lookback_minutes=2880,
        )
        obj_pts = _fetch_cloudwatch_metric_stat(
            cw_client,
            namespace="AWS/S3",
            metric_name="NumberOfObjects",
            dimensions=[
                {"Name": "BucketName", "Value": resource.resource_name},
                {"Name": "StorageType", "Value": "AllStorageTypes"},
            ],
            period_seconds=86400,
            lookback_minutes=2880,
        )
        return ResourceMetricSnapshot(
            resourceId=resource.id,
            requestId=resource.request_id,
            resourceName=resource.resource_name,
            resourceType="S3",
            environment=resource.environment,
            region=resource.aws_region,
            resourceStatus=resource.resource_status,
            dataSource="AWS_CLOUDWATCH",
            availabilityNote="AWS/S3 daily storage metrics (reported once per 24h when enabled).",
            bucketSizeBytes=size_pts[-1].value if size_pts else None,
            objectCount=int(obj_pts[-1].value) if obj_pts else None,
        )

    except Exception as exc:
        platform_logger.warning(
            "Failed fetching CloudWatch metrics",
            extra={
                "resource_type": resource.resource_type,
                "environment": resource.environment,
                "error_details": redact_sensitive_text(str(exc)),
            },
        )
        return ResourceMetricSnapshot(
            resourceId=resource.id,
            requestId=resource.request_id,
            resourceName=resource.resource_name,
            resourceType=resource.resource_type,  # type: ignore[arg-type]
            environment=resource.environment,
            region=resource.aws_region,
            resourceStatus=resource.resource_status,
            dataSource="AWS_NOT_CONFIGURED",
            availabilityNote="Unable to retrieve live CloudWatch metrics; verify IAM permissions and AWS credentials.",
        )


def _map_ec2_state(aws_state: str) -> str:
    s = aws_state.strip().lower()
    if s == "running":
        return "Running"
    if s == "pending":
        return "Provisioning"
    if s in {"stopped", "stopping"}:
        return "Stopped"
    if s in {"terminated", "shutting-down"}:
        return "Terminated"
    return "Degraded"


def _map_rds_state(aws_state: str) -> str:
    s = aws_state.strip().lower()
    if s == "available":
        return "Available"
    if s in {"creating", "modifying", "backing-up", "rebooting"}:
        return "Provisioning"
    if s in {"stopped", "stopping"}:
        return "Stopped"
    if s in {"deleting", "deleted"}:
        return "Terminated"
    return "Degraded"


def sync_aws_inventory_status(
    db: Session,
    *,
    owner_id: str | None = None,
    actor: User | None = None,
    ec2_client=None,
    s3_client=None,
    rds_client=None,
) -> AwsSyncResponse:
    """Query live AWS EC2/S3/RDS state to detect console deletions or drift and sync PostgreSQL."""
    settings = get_settings()
    query = db.query(InfraResource).options(joinedload(InfraResource.owner))
    if owner_id:
        query = query.filter(InfraResource.owner_id == owner_id)
    rows = query.order_by(InfraResource.created_at.desc()).all()

    injected = any(c is not None for c in (ec2_client, s3_client, rds_client))
    if not settings.aws_monitoring_enabled and not injected:
        return AwsSyncResponse(
            awsConfigured=False,
            syncedCount=0,
            updatedCount=0,
            driftDetectedCount=0,
            message="AWS live sync is disabled (AWS_MONITORING_ENABLED=false).",
            resources=[InfraResourceResponse.from_orm_resource(r) for r in rows],
        )

    synced = 0
    updated = 0
    drift_count = 0

    for res in rows:
        live_status: str | None = None
        try:
            if res.resource_type == "EC2":
                client = ec2_client
                if client is None:
                    import boto3

                    client = boto3.client("ec2", region_name=res.aws_region)
                resp = client.describe_instances(InstanceIds=[res.aws_resource_identifier])
                reservations = resp.get("Reservations", [])
                if not reservations or not reservations[0].get("Instances"):
                    live_status = "Terminated"
                else:
                    aws_state = reservations[0]["Instances"][0].get("State", {}).get("Name", "")
                    live_status = _map_ec2_state(aws_state)

            elif res.resource_type == "S3":
                client = s3_client
                if client is None:
                    import boto3

                    client = boto3.client("s3", region_name=res.aws_region)
                client.head_bucket(Bucket=res.resource_name)
                live_status = "Available"

            elif res.resource_type == "RDS":
                client = rds_client
                if client is None:
                    import boto3

                    client = boto3.client("rds", region_name=res.aws_region)
                resp = client.describe_db_instances(
                    DBInstanceIdentifier=res.aws_resource_identifier
                )
                instances = resp.get("DBInstances", [])
                if not instances:
                    live_status = "Deleted"
                else:
                    live_status = _map_rds_state(instances[0].get("DBInstanceStatus", ""))

            synced += 1
        except Exception as exc:
            err_text = str(exc)
            lower_err = err_text.lower()
            if (
                "invalidinstanceid.notfound" in lower_err
                or "nosuchbucket" in lower_err
                or "404" in lower_err
                or "not found" in lower_err
                or "dbinstancenotfound" in lower_err
            ):
                live_status = "Terminated" if res.resource_type == "EC2" else "Deleted"
                synced += 1
            else:
                platform_logger.warning(
                    "AWS inventory sync failed for resource",
                    extra={
                        "resource_type": res.resource_type,
                        "error_details": redact_sensitive_text(err_text),
                    },
                )
                continue

        if live_status and live_status != res.resource_status:
            prev_status = res.resource_status
            res.resource_status = live_status
            updated += 1
            if live_status in {"Terminated", "Deleted", "Stopped", "Degraded"}:
                drift_count += 1
            if actor is not None:
                db.add(
                    AuditLog(
                        user_id=actor.id,
                        actor_name=actor.full_name,
                        actor_role=actor.role,
                        action="AWS_DRIFT_SYNC",
                        target=res.aws_resource_identifier,
                        description=(
                            f"Synced {res.resource_type} '{res.resource_name}' status from AWS: "
                            f"{prev_status} -> {live_status}."
                        ),
                        severity="warning"
                        if live_status in {"Terminated", "Deleted"}
                        else "info",
                    )
                )

    if updated > 0:
        db.commit()
        for r in rows:
            db.refresh(r)

    return AwsSyncResponse(
        awsConfigured=True,
        syncedCount=synced,
        updatedCount=updated,
        driftDetectedCount=drift_count,
        message=(
            f"Checked {synced} AWS resource(s); updated {updated} status record(s)."
            if synced > 0
            else "No provisioned resources found to check."
        ),
        resources=[InfraResourceResponse.from_orm_resource(r) for r in rows],
    )
