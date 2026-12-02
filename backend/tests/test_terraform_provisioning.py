import shutil
import subprocess
from pathlib import Path
import pytest
from app.models.platform import InfraRequest, ProvisioningDeployment
from app.services.provisioning_service import (
    create_deployment_job,
    execute_apply_phase,
    execute_plan_phase,
)
from app.services.terraform_mapper import build_state_key, build_tfvars_payload
from app.services.terraform_runner import (
    TerraformCommandResult,
    TerraformRunner,
    classify_terraform_error,
    sanitize_log_output,
)
from tests.conftest import auth_headers_for


def test_terraform_files_pass_fmt_check():
    terraform_bin = shutil.which("terraform")
    if not terraform_bin:
        pytest.skip("Terraform binary not present on PATH")
    repo_tf = Path(__file__).resolve().parents[2] / "terraform"
    proc = subprocess.run(
        [terraform_bin, "fmt", "-check", "-recursive"],
        cwd=str(repo_tf),
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"Terraform formatting failed:\n{proc.stdout}\n{proc.stderr}"


def test_tfvars_mapping_and_state_isolation(db_session):
    req = InfraRequest(
        id="CP-2026-9001",
        developer_id="usr-test-dev1",
        application_name="Payments; rm -rf /",
        resource_type="EC2",
        environment="Development",
        aws_region="eu-west-1",
        resource_config={
            "kind": "EC2",
            "applicationName": "Payments; rm -rf /",
            "instanceType": "t3.medium",
            "storageSizeGb": 40,
        },
        business_justification="Testing safe tfvars mapping.",
        approval_status="APPROVED",
        deployment_status="APPROVED",
    )
    dep1 = ProvisioningDeployment(
        id="DEP-2026-0001",
        request_id=req.id,
        idempotency_key=f"{req.id}:DEP-2026-0001",
        resource_type="EC2",
        environment="Development",
        aws_region="eu-west-1",
        terraform_status="QUEUED",
        terraform_workspace="development-dep-2026-0001",
        state_bucket="cloudpro-test-state",
        state_key=build_state_key("Development", req.application_name, "DEP-2026-0001"),
    )
    dep2 = ProvisioningDeployment(
        id="DEP-2026-0002",
        request_id="CP-2026-9002",
        idempotency_key="CP-2026-9002:DEP-2026-0002",
        resource_type="S3",
        environment="Staging",
        aws_region="eu-west-1",
        terraform_status="QUEUED",
        terraform_workspace="staging-dep-2026-0002",
        state_bucket="cloudpro-test-state",
        state_key=build_state_key("Staging", "billing-bucket", "DEP-2026-0002"),
    )

    assert dep1.state_key != dep2.state_key
    assert ";" not in dep1.state_key

    tfvars = build_tfvars_payload(req, dep1)
    assert tfvars["application_name"] == "payments-rm-rf"
    assert tfvars["instance_type"] == "t3.medium"
    assert tfvars["enable_public_ip"] is False
    assert tfvars["enable_rds_provisioning"] is False

    # Unapproved requests must be rejected by mapper
    req.approval_status = "PENDING_APPROVAL"
    with pytest.raises(ValueError, match="unapproved"):
        build_tfvars_payload(req, dep1)


def test_full_plan_review_and_gated_apply_lifecycle(client):
    dev_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    # Submit S3 request
    create_resp = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "S3",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Private S3 bucket for Phase 4 integration test.",
            "spec": {
                "kind": "S3",
                "bucketName": "phase4-dev-artifacts",
                "storageRequirementGb": 100,
                "storageTier": "Standard (S3)",
            },
        },
    )
    assert create_resp.status_code == 201
    req_id = create_resp.json()["id"]

    # Developer cannot trigger admin apply endpoint
    assert (
        client.post("/api/admin/deployments/DEP-2026-0001/apply", headers=dev_headers).status_code
        == 403
    )

    # Admin approves request -> eager worker plans -> PLAN_REVIEW
    approve_resp = client.patch(
        f"/api/admin/requests/{req_id}/approve",
        headers=admin_headers,
    )
    assert approve_resp.status_code == 200
    dep_id = approve_resp.json()["deploymentId"]
    assert approve_resp.json()["deploymentStatus"] == "PLAN_REVIEW"

    # Explicit Admin Apply -> APPLYING -> eager worker -> DEPLOYED + InfraResource created
    apply_resp = client.post(
        f"/api/admin/deployments/{dep_id}/apply",
        headers=admin_headers,
    )
    assert apply_resp.status_code == 200

    dep_detail = client.get(f"/api/admin/deployments/{dep_id}", headers=admin_headers)
    assert dep_detail.status_code == 200
    assert dep_detail.json()["terraformStatus"] == "DEPLOYED"
    assert dep_detail.json()["awsResourceIds"]["s3_bucket_name"] is not None

    # Developer sees deployed resource in /api/infrastructure
    infra = client.get("/api/infrastructure", headers=dev_headers)
    assert infra.status_code == 200
    assert any(r["requestId"] == req_id for r in infra.json())

    # Cannot apply an already DEPLOYED job again
    reapply = client.post(
        f"/api/admin/deployments/{dep_id}/apply",
        headers=admin_headers,
    )
    assert reapply.status_code == 409


def test_duplicate_deployment_prevention_and_cancel(client, db_session):
    dev_headers = auth_headers_for(client, "subair@company.com", "DevPass!123", "developer")
    admin_headers = auth_headers_for(client, "admin@company.com", "AdminPass!123", "admin")

    create_resp = client.post(
        "/api/requests",
        headers=dev_headers,
        json={
            "resourceType": "EC2",
            "environment": "Development",
            "region": "eu-west-1",
            "businessJustification": "Testing duplicate prevention and cancel.",
            "spec": {
                "kind": "EC2",
                "applicationName": "dup-test-node",
                "instanceType": "t3.micro",
                "storageSizeGb": 20,
            },
        },
    )
    req_id = create_resp.json()["id"]
    approve_resp = client.patch(
        f"/api/admin/requests/{req_id}/approve",
        headers=admin_headers,
    )
    dep_id = approve_resp.json()["deploymentId"]

    # Duplicate deployment creation for same request must fail with 409
    req_row = db_session.query(InfraRequest).filter(InfraRequest.id == req_id).first()
    admin_row = req_row.reviewed_by
    with pytest.raises(Exception) as exc_info:
        create_deployment_job(db_session, req_row, admin_row)
    assert "409" in str(exc_info.value) or "Duplicate deployment" in str(exc_info.value)

    # Admin can cancel a PLAN_REVIEW deployment safely
    cancel_resp = client.post(
        f"/api/admin/deployments/{dep_id}/cancel",
        headers=admin_headers,
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["terraformStatus"] == "CANCELLED"


def test_failure_handling_and_secret_redaction(db_session, monkeypatch):
    monkeypatch.setenv("TERRAFORM_EXECUTION_MODE", "real")
    from app.core.config import get_settings

    get_settings.cache_clear()

    # Verify log sanitizer redacts secrets
    raw = "AWS_SECRET_ACCESS_KEY=supersecret123 password=my_db_pass"
    sanitized = sanitize_log_output(raw)
    assert "supersecret123" not in sanitized
    assert "my_db_pass" not in sanitized
    assert "[REDACTED]" in sanitized

    assert "STATE_LOCK_CONFLICT" in classify_terraform_error("Error acquiring the state lock")
    assert "AWS_AUTH_ERROR" in classify_terraform_error("No valid credential sources found")

    class FailingRunner(TerraformRunner):
        def run_plan(self, *args, **kwargs):
            return TerraformCommandResult(
                success=False,
                summary="Terraform plan failed.",
                output="Error: No valid credential sources for AWS Provider",
                error_category="AWS_AUTH_ERROR: Valid AWS IAM role/credentials are required.",
            )

    req = InfraRequest(
        id="CP-2026-9999",
        developer_id="usr-test-dev1",
        application_name="fail-test-node",
        resource_type="EC2",
        environment="Development",
        aws_region="eu-west-1",
        resource_config={
            "kind": "EC2",
            "applicationName": "fail-test-node",
            "instanceType": "t3.micro",
            "storageSizeGb": 20,
        },
        business_justification="Testing failure state preservation.",
        approval_status="APPROVED",
        deployment_status="APPROVED",
    )
    db_session.add(req)
    db_session.commit()

    from app.models.platform import User

    admin = db_session.query(User).filter(User.role == "admin").first()
    dep = create_deployment_job(db_session, req, admin)
    failed_dep = execute_plan_phase(db_session, dep.id, runner=FailingRunner())
    assert failed_dep.terraform_status == "FAILED"
    assert "AWS_AUTH_ERROR" in (failed_dep.error_message or "")
    get_settings.cache_clear()
