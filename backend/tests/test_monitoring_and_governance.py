from datetime import datetime, timezone
from uuid import uuid4
from app.core.logging_config import redact_sensitive_text
from app.models.platform import (
    InfraRequest,
    InfraResource,
    MonitoringAlert,
    ProvisioningDeployment,
    ResourcePolicy,
)
from app.schemas.monitoring import UpdateMonitoringConfigPayload
from app.services.aws_monitoring_service import (
    collect_resource_metrics,
    create_alert,
    update_monitoring_config,
)
from app.services.cost_governance_service import get_cost_overview
from tests.conftest import auth_headers_for


def _seed_sample_infra(db_session, *, owner_id: str = "usr-test-dev1"):
    now = datetime.now(timezone.utc)
    req_ec2 = InfraRequest(
        id="CP-2026-9001",
        developer_id=owner_id,
        resource_type="EC2",
        application_name="payments-api",
        environment="Development",
        aws_region="eu-west-1",
        approval_status="APPROVED",
        deployment_status="DEPLOYED",
        business_justification="Sample EC2 API",
        resource_config={
            "instanceType": "t3.small",
            "storageSizeGb": 30,
            "enable_public_ip": False,
        },
        created_at=now,
        updated_at=now,
    )
    req_s3 = InfraRequest(
        id="CP-2026-9002",
        developer_id=owner_id,
        resource_type="S3",
        application_name="cloudpro-artifacts-dev",
        environment="Development",
        aws_region="eu-west-1",
        approval_status="APPROVED",
        deployment_status="DEPLOYED",
        business_justification="Artifact bucket",
        resource_config={
            "bucketName": "cloudpro-artifacts-dev",
            "storageRequirementGb": 100,
            "storageTier": "Standard (S3)",
        },
        created_at=now,
        updated_at=now,
    )
    req_rds = InfraRequest(
        id="CP-2026-9003",
        developer_id=owner_id,
        resource_type="RDS",
        application_name="orders-pg-db",
        environment="Staging",
        aws_region="eu-west-1",
        approval_status="APPROVED",
        deployment_status="DEPLOYED",
        business_justification="Orders PostgreSQL DB",
        resource_config={
            "databaseName": "orders_pg_db",
            "databaseEngine": "PostgreSQL",
            "instanceSize": "db.t3.small",
            "storageSizeGb": 50,
        },
        created_at=now,
        updated_at=now,
    )
    res_ec2 = InfraResource(
        id="res-ec2-9001",
        request_id=req_ec2.id,
        owner_id=owner_id,
        resource_name="payments-api",
        resource_type="EC2",
        environment="Development",
        aws_region="eu-west-1",
        aws_resource_identifier="i-0123456789abcdef0",
        resource_status="RUNNING",
        endpoint_or_ip="10.0.1.24",
        spec_summary="t3.small / 30 GB gp3",
        created_at=now,
    )
    res_s3 = InfraResource(
        id="res-s3-9002",
        request_id=req_s3.id,
        owner_id=owner_id,
        resource_name="cloudpro-artifacts-dev",
        resource_type="S3",
        environment="Development",
        aws_region="eu-west-1",
        aws_resource_identifier="arn:aws:s3:::cloudpro-artifacts-dev",
        resource_status="AVAILABLE",
        endpoint_or_ip="arn:aws:s3:::cloudpro-artifacts-dev",
        spec_summary="100 GB / Standard (S3)",
        created_at=now,
    )
    res_rds = InfraResource(
        id="res-rds-9003",
        request_id=req_rds.id,
        owner_id=owner_id,
        resource_name="orders-pg-db",
        resource_type="RDS",
        environment="Staging",
        aws_region="eu-west-1",
        aws_resource_identifier="orders-pg-db-staging",
        resource_status="AVAILABLE",
        endpoint_or_ip="orders-pg-db-staging.internal:5432",
        spec_summary="PostgreSQL / db.t3.small / 50 GB",
        created_at=now,
    )
    db_session.add_all([req_ec2, req_s3, req_rds, res_ec2, res_s3, res_rds])
    db_session.commit()
    return res_ec2, res_s3, res_rds


def test_health_probes_and_sanitization(client, monkeypatch):
    live = client.get("/health/live")
    assert live.status_code == 200
    assert live.json() == {"status": "alive"}

    basic = client.get("/health")
    assert basic.status_code == 200
    assert basic.json()["status"] == "ok"

    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"
    assert "dependencies" in ready.json()

    from app.api import health as health_module

    monkeypatch.setattr(health_module, "check_redis_health", lambda: (False, "disconnected"))
    degraded = client.get("/health/ready")
    assert degraded.status_code == 503
    assert degraded.json()["status"] == "degraded"
    assert degraded.json()["dependencies"]["redis"] == "disconnected"


def test_cloudwatch_metrics_collection_and_fallback(db_session):
    res_ec2, res_s3, res_rds = _seed_sample_infra(db_session)

    # Without AWS monitoring enabled and without injected client, no fake telemetry is generated
    disabled_snapshot = collect_resource_metrics(db_session, res_ec2)
    assert disabled_snapshot.dataSource == "AWS_NOT_CONFIGURED"
    assert disabled_snapshot.cpuUtilizationPct is None

    update_monitoring_config(db_session, UpdateMonitoringConfigPayload(cloudwatchAgentEnabled=True))

    now = datetime.now(timezone.utc)

    class FakeCWClient:
        def get_metric_statistics(self, *, Namespace, MetricName, Statistics, **_kwargs):
            stat = Statistics[0]
            values = {
                ("AWS/EC2", "CPUUtilization"): 42.5,
                ("AWS/EC2", "NetworkIn"): 20480.0,
                ("AWS/EC2", "NetworkOut"): 10240.0,
                ("AWS/EC2", "StatusCheckFailed"): 0.0,
                ("CWAgent", "mem_used_percent"): 61.2,
                ("CWAgent", "disk_used_percent"): 34.0,
                ("AWS/RDS", "CPUUtilization"): 28.4,
                ("AWS/RDS", "DatabaseConnections"): 7.0,
                ("AWS/RDS", "FreeStorageSpace"): float(35 * 1024**3),
                ("AWS/RDS", "ReadIOPS"): 12.0,
                ("AWS/RDS", "WriteIOPS"): 5.0,
                ("AWS/S3", "BucketSizeBytes"): 1048576.0,
                ("AWS/S3", "NumberOfObjects"): 42.0,
            }
            val = values.get((Namespace, MetricName), 0.0)
            return {"Datapoints": [{"Timestamp": now, stat: val}]}

    fake_cw = FakeCWClient()

    ec2_snap = collect_resource_metrics(db_session, res_ec2, cw_client=fake_cw)
    assert ec2_snap.dataSource == "AWS_CLOUDWATCH"
    assert ec2_snap.cpuUtilizationPct == 42.5
    assert ec2_snap.memoryUtilizationPct == 61.2
    assert ec2_snap.diskUsedPct == 34.0
    assert ec2_snap.statusCheckPassed is True

    rds_snap = collect_resource_metrics(db_session, res_rds, cw_client=fake_cw)
    assert rds_snap.dataSource == "AWS_CLOUDWATCH"
    assert rds_snap.cpuUtilizationPct == 28.4
    assert rds_snap.dbConnections == 7.0
    assert rds_snap.freeStorageGb == 35.0

    s3_snap = collect_resource_metrics(db_session, res_s3, cw_client=fake_cw)
    assert s3_snap.dataSource == "AWS_CLOUDWATCH"
    assert s3_snap.bucketSizeBytes == 1048576.0
    assert s3_snap.objectCount == 42


def test_monitoring_rbac_alerts_and_config(client, db_session):
    res_ec2, _, _ = _seed_sample_infra(db_session)
    dev1_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")
    dev2_headers = auth_headers_for(client, "ahmed@company.com", "DevPass!456", "developer")
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    ov = client.get("/api/monitoring/developer/overview", headers=dev1_headers)
    assert ov.status_code == 200
    assert len(ov.json()["resources"]) == 3

    own_res = client.get(f"/api/monitoring/resources/{res_ec2.id}", headers=dev1_headers)
    assert own_res.status_code == 200

    forbidden_res = client.get(f"/api/monitoring/resources/{res_ec2.id}", headers=dev2_headers)
    assert forbidden_res.status_code == 403

    assert client.get("/api/monitoring/admin/overview", headers=dev1_headers).status_code == 403
    assert client.get("/api/monitoring/config", headers=dev1_headers).status_code == 403
    assert client.get("/api/monitoring/costs", headers=dev1_headers).status_code == 403
    assert client.get("/api/monitoring/security", headers=dev1_headers).status_code == 403

    cfg_resp = client.patch(
        "/api/monitoring/config",
        headers=admin_headers,
        json={"cpuHighThresholdPct": 85.0, "monthlyBudgetUsd": 750.0, "alertEmailEnabled": True},
    )
    assert cfg_resp.status_code == 200
    assert cfg_resp.json()["cpuHighThresholdPct"] == 85.0
    assert cfg_resp.json()["monthlyBudgetUsd"] == 750.0

    alert = create_alert(
        db_session,
        source="Terraform",
        severity="critical",
        resource_id="dep-test-001",
        resource_name="payments-api",
        environment="Development",
        owner_id="usr-test-dev1",
        title="Terraform Plan Timeout",
        message="Transient provider timeout",
    )
    assert isinstance(alert, MonitoringAlert)

    ack = client.patch(f"/api/monitoring/alerts/{alert.id}/acknowledge", headers=admin_headers)
    assert ack.status_code == 200
    assert ack.json()["status"] == "ACKNOWLEDGED"

    res = client.patch(f"/api/monitoring/alerts/{alert.id}/resolve", headers=admin_headers)
    assert res.status_code == 200
    assert res.json()["status"] == "RESOLVED"


def test_cost_governance_distinguishes_estimate_vs_cost_explorer(db_session, client):
    _seed_sample_infra(db_session)
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    resp = client.get("/api/monitoring/costs", headers=admin_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["costExplorerEnabled"] is False
    assert body["estimatedMonthlyUsd"] > 0
    assert body["actualBilledUsd"] is None
    assert all(item["source"] == "ESTIMATE" for item in body["byService"])
    assert "estimated" in body["billingNotice"].lower()

    class FakeCostExplorer:
        def get_cost_and_usage(self, **_kwargs):
            return {
                "ResultsByTime": [
                    {
                        "TimePeriod": {"Start": "2026-12-01"},
                        "Groups": [
                            {"Keys": ["AmazonEC2"], "Metrics": {"UnblendedCost": {"Amount": "45.50"}}},
                            {"Keys": ["AmazonRDS"], "Metrics": {"UnblendedCost": {"Amount": "21.25"}}},
                        ],
                    }
                ]
            }

    ce_overview = get_cost_overview(db_session, ce_client=FakeCostExplorer())
    assert ce_overview.costExplorerEnabled is True
    assert ce_overview.actualBilledUsd == 66.75
    assert len(ce_overview.byService) == 2
    assert all(item.source == "AWS_COST_EXPLORER" for item in ce_overview.byService)


def test_security_compliance_scan_and_disclaimer(client, db_session):
    _seed_sample_infra(db_session)
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    scan = client.post("/api/monitoring/security/scan", headers=admin_headers)
    assert scan.status_code == 200
    body = scan.json()
    assert body["totalResourcesChecked"] == 3
    assert body["passingChecks"] == 3
    assert body["warningChecks"] == 0
    assert "does not constitute formal iso 27001" in body["disclaimer"].lower()


def test_expanded_policy_limits_enforced(client, db_session):
    dev_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")

    dev_pol = db_session.query(ResourcePolicy).filter(ResourcePolicy.environment == "Development").first()
    assert dev_pol is not None
    dev_pol.max_ebs_storage_gb = 40
    dev_pol.allowed_s3_tiers = ["Standard (S3)"]
    dev_pol.rds_enabled = False
    dev_pol.max_resources_per_developer = 3
    db_session.commit()

    ec2_over = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "EC2",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Valid justification for API server.",
            "spec": {
                "kind": "EC2",
                "applicationName": "api-over-ebs",
                "instanceType": "t3.micro",
                "storageSizeGb": 60,
            },
        },
    )
    assert ec2_over.status_code == 422
    assert "ebs" in ec2_over.json()["detail"].lower()

    s3_bad_tier = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "S3",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Valid justification for archive bucket.",
            "spec": {
                "kind": "S3",
                "bucketName": "cloudpro-bad-tier-bucket",
                "storageRequirementGb": 50,
                "storageTier": "Glacier Instant Retrieval",
            },
        },
    )
    assert s3_bad_tier.status_code == 422
    assert "storage tier" in s3_bad_tier.json()["detail"].lower()

    rds_disabled = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "RDS",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Valid justification for dev database.",
            "spec": {
                "kind": "RDS",
                "databaseName": "dev_db",
                "databaseEngine": "PostgreSQL",
                "instanceSize": "db.t3.micro",
                "storageSizeGb": 20,
            },
        },
    )
    assert rds_disabled.status_code == 422
    assert "disabled" in rds_disabled.json()["detail"].lower()


def test_safe_deployment_retry_and_secret_redaction(client, db_session):
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")
    now = datetime.now(timezone.utc)
    req = InfraRequest(
        id=f"CP-2026-{uuid4().hex[:4]}",
        developer_id="usr-test-dev1",
        resource_type="EC2",
        application_name="retry-target",
        environment="Development",
        aws_region="eu-west-1",
        approval_status="APPROVED",
        deployment_status="FAILED",
        business_justification="Retry test",
        resource_config={"instanceType": "t3.micro", "storageSizeGb": 20},
        created_at=now,
        updated_at=now,
    )
    dep_plan_fail = ProvisioningDeployment(
        id="dep-plan-fail",
        request_id=req.id,
        idempotency_key=f"idem-{uuid4().hex[:8]}",
        resource_type="EC2",
        environment="Development",
        aws_region="eu-west-1",
        terraform_workspace="development",
        terraform_status="FAILED",
        state_key="development/retry-target/terraform.tfstate",
        error_message="Provider timeout during plan",
        retry_count=0,
        max_retries=1,
        approved_for_apply_by_id=None,
    )
    dep_apply_fail = ProvisioningDeployment(
        id="dep-apply-fail",
        request_id=req.id,
        idempotency_key=f"idem-{uuid4().hex[:8]}",
        resource_type="EC2",
        environment="Development",
        aws_region="eu-west-1",
        terraform_workspace="development",
        terraform_status="FAILED",
        state_key="development/retry-target-2/terraform.tfstate",
        error_message="Apply error mid-run",
        retry_count=0,
        max_retries=2,
        approved_for_apply_by_id="usr-test-admin",
    )
    db_session.add_all([req, dep_plan_fail, dep_apply_fail])
    db_session.commit()

    retry_ok = client.post(f"/api/admin/deployments/{dep_plan_fail.id}/retry", headers=admin_headers)
    assert retry_ok.status_code == 200
    assert retry_ok.json()["terraformStatus"] == "QUEUED"
    assert retry_ok.json()["retryCount"] == 1

    dep_plan_fail.terraform_status = "FAILED"
    db_session.commit()
    retry_cap = client.post(f"/api/admin/deployments/{dep_plan_fail.id}/retry", headers=admin_headers)
    assert retry_cap.status_code == 409

    retry_apply_blocked = client.post(
        f"/api/admin/deployments/{dep_apply_fail.id}/retry",
        headers=admin_headers,
    )
    assert retry_apply_blocked.status_code == 409
    assert "apply phase" in retry_apply_blocked.json()["detail"].lower()

    raw = "Error connecting postgresql+psycopg://admin:SuperSecretPass@db.internal:5432/cloudpro Bearer eyJhbGciOiJIUzI1NiJ9 AKIAIOSFODNN7EXAMPLE"
    redacted = redact_sensitive_text(raw)
    assert "SuperSecretPass" not in redacted
    assert "eyJhbGciOiJIUzI1NiJ9" not in redacted
    assert "AKIAIOSFODNN7EXAMPLE" not in redacted


def test_aws_drift_sync_and_admin_destroy(client, db_session):
    from app.services.aws_monitoring_service import sync_aws_inventory_status

    res_ec2, res_s3, res_rds = _seed_sample_infra(db_session)
    # Attach a DEPLOYED deployment for res_ec2 so destroy endpoint can resolve it
    dep = ProvisioningDeployment(
        id="dep-ec2-9001",
        request_id=res_ec2.request_id,
        idempotency_key=f"idem-{uuid4().hex[:8]}",
        resource_type="EC2",
        environment="Development",
        aws_region="eu-west-1",
        terraform_workspace="development-ec2-9001",
        terraform_status="DEPLOYED",
        state_key="development/payments-api/terraform.tfstate",
    )
    db_session.add(dep)
    db_session.commit()

    class FakeEC2:
        def describe_instances(self, **_kwargs):
            return {"Reservations": [{"Instances": [{"State": {"Name": "terminated"}}]}]}

    class FakeS3:
        def head_bucket(self, **_kwargs):
            raise RuntimeError("404 NoSuchBucket")

    class FakeRDS:
        def describe_db_instances(self, **_kwargs):
            return {"DBInstances": [{"DBInstanceStatus": "available"}]}

    sync_res = sync_aws_inventory_status(
        db_session,
        ec2_client=FakeEC2(),
        s3_client=FakeS3(),
        rds_client=FakeRDS(),
    )
    assert sync_res.awsConfigured is True
    assert sync_res.syncedCount == 3
    assert sync_res.updatedCount == 3
    assert sync_res.driftDetectedCount == 2

    statuses = {r.id: r.status for r in sync_res.resources}
    assert statuses[res_ec2.id] == "Terminated"
    assert statuses[res_s3.id] == "Deleted"
    assert statuses[res_rds.id] == "Available"

    # Reset EC2 status back to Running to test admin terraform destroy endpoint
    res_ec2.resource_status = "Running"
    db_session.commit()

    dev_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    # Developers cannot destroy infrastructure
    assert (
        client.post(f"/api/admin/infrastructure/{res_ec2.id}/destroy", headers=dev_headers).status_code
        == 403
    )

    destroyed = client.post(
        f"/api/admin/infrastructure/{res_ec2.id}/destroy",
        headers=admin_headers,
    )
    assert destroyed.status_code == 200
    assert destroyed.json()["status"] == "Terminated"

    # Destroying again returns 409 Conflict
    second = client.post(
        f"/api/admin/infrastructure/{res_ec2.id}/destroy",
        headers=admin_headers,
    )
    assert second.status_code == 409
