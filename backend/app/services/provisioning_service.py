from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from ..core.config import get_settings
from ..models.platform import (
    AuditLog,
    DeploymentLog,
    InfraRequest,
    InfraResource,
    ProvisioningDeployment,
    User,
)
from .aws_monitoring_service import create_alert
from .terraform_mapper import build_state_key, prepare_job_workspace
from .terraform_runner import TerraformRunner, sanitize_log_output
from ..schemas.admin import InfraResourceResponse


def _generate_deployment_id(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    count = db.query(func.count(ProvisioningDeployment.id)).scalar() or 0
    seq = count + 1
    candidate = f"DEP-{year}-{seq:04d}"
    while (
        db.query(ProvisioningDeployment)
        .filter(ProvisioningDeployment.id == candidate)
        .first()
    ):
        seq += 1
        candidate = f"DEP-{year}-{seq:04d}"
    return candidate


def _append_log(
    db: Session,
    *,
    request_id: str,
    deployment_id: str,
    stage: str,
    level: str,
    status_val: str,
    message: str,
) -> None:
    db.add(
        DeploymentLog(
            id=f"log-{uuid4().hex[:10]}",
            request_id=request_id,
            deployment_id=deployment_id,
            stage=stage,
            level=level,
            deployment_status=status_val,
            log_message=sanitize_log_output(message),
            timestamp=datetime.now(timezone.utc),
        )
    )


def create_deployment_job(
    db: Session,
    req: InfraRequest,
    admin: User,
    *,
    commit: bool = True,
) -> ProvisioningDeployment:
    """Create an idempotent ProvisioningDeployment job for an approved request."""
    if req.approval_status != "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only APPROVED requests can enter the Terraform provisioning queue.",
        )

    # Idempotency: block duplicate non-failed/non-cancelled deployment for the same request
    existing_active = (
        db.query(ProvisioningDeployment)
        .filter(
            ProvisioningDeployment.request_id == req.id,
            ProvisioningDeployment.terraform_status.in_(
                ["QUEUED", "PLANNING", "PLAN_REVIEW", "APPLYING", "DEPLOYED"]
            ),
        )
        .first()
    )
    if existing_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Duplicate deployment prevented: Request '{req.id}' already has "
                f"deployment '{existing_active.id}' ({existing_active.terraform_status})."
            ),
        )

    settings = get_settings()
    deployment_id = _generate_deployment_id(db)
    state_key = build_state_key(req.environment, req.application_name, deployment_id)
    idempotency_key = f"{req.id}:{deployment_id}"
    now = datetime.now(timezone.utc)

    deployment = ProvisioningDeployment(
        id=deployment_id,
        request_id=req.id,
        idempotency_key=idempotency_key,
        resource_type=req.resource_type,
        environment=req.environment,
        aws_region=req.aws_region,
        terraform_status="QUEUED",
        terraform_workspace=f"{req.environment.lower()}-{deployment_id.lower()}",
        state_bucket=settings.terraform_state_bucket,
        state_key=state_key,
        triggered_by_id=admin.id,
        created_at=now,
        updated_at=now,
    )
    db.add(deployment)
    # Flush deployment row first so PostgreSQL FK constraint on deployment_logs.deployment_id succeeds
    db.flush()
    req.deployment_status = "QUEUED"
    req.updated_at = now

    _append_log(
        db,
        request_id=req.id,
        deployment_id=deployment_id,
        stage="Queue",
        level="INFO",
        status_val="QUEUED",
        message=f"Provisioning job {deployment_id} created with isolated state key {state_key}.",
    )
    if commit:
        db.commit()
        db.refresh(deployment)
    return deployment


def retry_failed_deployment(
    db: Session,
    deployment_id: str,
    admin: User,
) -> ProvisioningDeployment:
    """Controlled retry ONLY for safe transient planning/lock/timeout errors (never destructive operations)."""
    deployment = (
        db.query(ProvisioningDeployment)
        .options(joinedload(ProvisioningDeployment.request))
        .filter(ProvisioningDeployment.id == deployment_id)
        .first()
    )
    if not deployment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Deployment '{deployment_id}' not found.",
        )

    if deployment.terraform_status != "FAILED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only FAILED deployments can be retried (current status: {deployment.terraform_status}).",
        )

    if deployment.approved_for_apply_by_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Deployment failed during APPLY phase. Automatic/blind retries of apply are blocked; "
                "inspect state and logs manually before creating a new deployment."
            ),
        )

    if deployment.retry_count >= deployment.max_retries:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Retry limit reached ({deployment.retry_count}/{deployment.max_retries}).",
        )

    now = datetime.now(timezone.utc)
    deployment.retry_count += 1
    deployment.terraform_status = "QUEUED"
    deployment.error_message = None
    deployment.completed_at = None
    deployment.updated_at = now
    deployment.request.deployment_status = "QUEUED"
    deployment.request.error_message = None

    _append_log(
        db,
        request_id=deployment.request_id,
        deployment_id=deployment.id,
        stage="Recovery",
        level="INFO",
        status_val="QUEUED",
        message=f"Admin {admin.full_name} initiated safe plan retry ({deployment.retry_count}/{deployment.max_retries}).",
    )
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="DEPLOYMENT_RETRY_QUEUED",
            target=deployment.id,
            description=f"Queued safe plan retry {deployment.retry_count}/{deployment.max_retries}.",
            severity="warning",
            timestamp=now,
        )
    )
    db.commit()
    db.refresh(deployment)
    return deployment


def execute_plan_phase(db: Session, deployment_id: str, runner: TerraformRunner | None = None) -> ProvisioningDeployment:
    """Worker phase 1: initialize Terraform, validate, and generate plan -> PLAN_REVIEW."""
    deployment = (
        db.query(ProvisioningDeployment)
        .options(joinedload(ProvisioningDeployment.request).joinedload(InfraRequest.developer))
        .filter(ProvisioningDeployment.id == deployment_id)
        .first()
    )
    if not deployment:
        raise ValueError(f"Deployment {deployment_id} not found.")

    if deployment.terraform_status != "QUEUED":
        return deployment

    req = deployment.request
    if req.approval_status != "APPROVED":
        deployment.terraform_status = "FAILED"
        deployment.error_message = "Security block: Request is not in APPROVED state."
        db.commit()
        return deployment

    now = datetime.now(timezone.utc)
    deployment.terraform_status = "PLANNING"
    deployment.started_at = now
    req.deployment_status = "PLANNING"
    _append_log(
        db,
        request_id=req.id,
        deployment_id=deployment.id,
        stage="Terraform Plan",
        level="INFO",
        status_val="PLANNING",
        message=f"Starting Terraform init, fmt, validate & plan for {req.resource_type} ({req.application_name}).",
    )
    db.commit()

    settings = get_settings()
    tf_runner = runner or TerraformRunner()

    try:
        job_dir, tfvars_path = prepare_job_workspace(req, deployment)
        result = tf_runner.run_plan(
            job_dir=job_dir,
            tfvars_path=tfvars_path,
            state_bucket=deployment.state_bucket,
            state_key=deployment.state_key,
            state_region=settings.terraform_state_region,
        )
    except Exception as exc:
        deployment.terraform_status = "FAILED"
        deployment.error_message = sanitize_log_output(str(exc))
        deployment.completed_at = datetime.now(timezone.utc)
        req.deployment_status = "FAILED"
        req.error_message = deployment.error_message
        _append_log(
            db,
            request_id=req.id,
            deployment_id=deployment.id,
            stage="Terraform Plan",
            level="ERROR",
            status_val="FAILED",
            message=f"Plan preparation failed: {deployment.error_message}",
        )
        db.commit()
        return deployment

    if result.success:
        deployment.terraform_status = "PLAN_REVIEW"
        deployment.terraform_plan_summary = result.summary
        req.deployment_status = "PLAN_REVIEW"
        _append_log(
            db,
            request_id=req.id,
            deployment_id=deployment.id,
            stage="Terraform Plan",
            level="SUCCESS",
            status_val="PLAN_REVIEW",
            message=f"{result.summary} Awaiting explicit Super Admin apply approval.",
        )
    else:
        deployment.terraform_status = "FAILED"
        deployment.terraform_plan_summary = result.summary
        deployment.error_message = result.error_category or result.summary
        deployment.completed_at = datetime.now(timezone.utc)
        req.deployment_status = "FAILED"
        req.error_message = deployment.error_message
        _append_log(
            db,
            request_id=req.id,
            deployment_id=deployment.id,
            stage="Terraform Plan",
            level="ERROR",
            status_val="FAILED",
            message=f"{deployment.error_message}\n{result.output[:1500]}",
        )
        db.commit()
        create_alert(
            db,
            source="Terraform",
            severity="critical",
            resource_id=deployment.id,
            resource_name=req.application_name,
            environment=req.environment,
            owner_id=req.developer_id,
            title=f"Terraform Plan Failed ({deployment.id})",
            message=deployment.error_message or "Terraform planning failed.",
        )

    db.commit()
    db.refresh(deployment)
    return deployment


def authorize_deployment_apply(
    db: Session,
    deployment_id: str,
    admin: User,
) -> ProvisioningDeployment:
    """Explicit administrator gate authorizing terraform apply on a PLAN_REVIEW job."""
    deployment = (
        db.query(ProvisioningDeployment)
        .options(joinedload(ProvisioningDeployment.request))
        .filter(ProvisioningDeployment.id == deployment_id)
        .first()
    )
    if not deployment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Deployment '{deployment_id}' not found.",
        )

    if deployment.request.approval_status != "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot apply a deployment whose parent request is not APPROVED.",
        )

    if deployment.terraform_status != "PLAN_REVIEW":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Deployment '{deployment_id}' is in '{deployment.terraform_status}' state; only PLAN_REVIEW jobs can be applied.",
        )

    if deployment.request.resource_type == "RDS" and not get_settings().terraform_enable_rds:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="RDS provisioning is disabled by cost-control policy (TERRAFORM_ENABLE_RDS=false).",
        )

    now = datetime.now(timezone.utc)
    deployment.terraform_status = "APPLYING"
    deployment.approved_for_apply_by_id = admin.id
    deployment.updated_at = now
    deployment.request.deployment_status = "APPLYING"

    _append_log(
        db,
        request_id=deployment.request_id,
        deployment_id=deployment.id,
        stage="Terraform Apply",
        level="INFO",
        status_val="APPLYING",
        message=f"{admin.full_name} authorized Terraform apply. Dispatching worker.",
    )
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="DEPLOYMENT_APPLY_AUTHORIZED",
            target=deployment.id,
            description=f"Authorized Terraform apply for request {deployment.request_id}.",
            severity="info",
            timestamp=now,
        )
    )
    db.commit()
    db.refresh(deployment)
    return deployment


def execute_apply_phase(
    db: Session,
    deployment_id: str,
    runner: TerraformRunner | None = None,
) -> ProvisioningDeployment:
    """Worker phase 2: apply approved plan -> DEPLOYED (or FAILED preserving state/logs)."""
    deployment = (
        db.query(ProvisioningDeployment)
        .options(joinedload(ProvisioningDeployment.request))
        .filter(ProvisioningDeployment.id == deployment_id)
        .first()
    )
    if not deployment:
        raise ValueError(f"Deployment {deployment_id} not found.")

    if deployment.terraform_status != "APPLYING":
        return deployment

    req = deployment.request
    settings = get_settings()
    job_dir = Path(settings.terraform_jobs_dir) / deployment.id
    tf_runner = runner or TerraformRunner()

    result = tf_runner.run_apply(
        job_dir=job_dir,
        resource_type=req.resource_type,
        app_name=req.application_name,
        aws_region=req.aws_region,
    )

    now = datetime.now(timezone.utc)
    if not result.success:
        deployment.terraform_status = "FAILED"
        deployment.error_message = result.error_category or result.summary
        deployment.completed_at = now
        req.deployment_status = "FAILED"
        req.error_message = deployment.error_message
        _append_log(
            db,
            request_id=req.id,
            deployment_id=deployment.id,
            stage="Terraform Apply",
            level="ERROR",
            status_val="FAILED",
            message=(
                f"{deployment.error_message} State preserved for investigation.\n"
                f"{result.output[:1500]}"
            ),
        )
        db.commit()
        create_alert(
            db,
            source="Terraform",
            severity="critical",
            resource_id=deployment.id,
            resource_name=req.application_name,
            environment=req.environment,
            owner_id=req.developer_id,
            title=f"Terraform Apply Failed ({deployment.id})",
            message=deployment.error_message or "Terraform apply failed; state preserved.",
        )
        db.refresh(deployment)
        return deployment

    outputs = result.outputs_json or {}
    clean_outputs = {
        k: (v.get("value") if isinstance(v, dict) else v)
        for k, v in outputs.items()
    }
    aws_resource_ids = {
        "resource_arn": clean_outputs.get("resource_arn"),
        "ec2_instance_id": clean_outputs.get("ec2_instance_id"),
        "s3_bucket_name": clean_outputs.get("s3_bucket_name"),
        "rds_endpoint": clean_outputs.get("rds_endpoint"),
    }

    deployment.terraform_status = "DEPLOYED"
    deployment.terraform_outputs = clean_outputs
    deployment.aws_resource_ids = aws_resource_ids
    deployment.completed_at = now
    req.deployment_status = "DEPLOYED"

    # Persist provisioned resource record in Supabase PostgreSQL
    existing_res = (
        db.query(InfraResource).filter(InfraResource.request_id == req.id).first()
    )
    if not existing_res:
        primary_id = (
            clean_outputs.get("ec2_instance_id")
            or clean_outputs.get("s3_bucket_name")
            or clean_outputs.get("rds_endpoint")
            or clean_outputs.get("resource_arn")
            or deployment.id
        )
        endpoint = (
            clean_outputs.get("ec2_private_ip")
            or clean_outputs.get("rds_endpoint")
            or (
                f"s3://{clean_outputs['s3_bucket_name']}"
                if clean_outputs.get("s3_bucket_name")
                else ""
            )
            or ""
        )
        cfg = req.resource_config or {}
        if req.resource_type == "EC2":
            summary = f"{cfg.get('instanceType', '')} • {cfg.get('storageSizeGb', '')} GB gp3"
            res_status = "Running"
        elif req.resource_type == "S3":
            summary = f"{cfg.get('storageRequirementGb', '')} GB • {cfg.get('storageTier', 'Standard (S3)')}"
            res_status = "Available"
        else:
            summary = f"{cfg.get('databaseEngine', '')} • {cfg.get('instanceSize', '')} • {cfg.get('storageSizeGb', '')} GB"
            res_status = "Available"

        db.add(
            InfraResource(
                id=f"res-{uuid4().hex[:10]}",
                request_id=req.id,
                owner_id=req.developer_id,
                aws_resource_identifier=str(primary_id),
                resource_name=str(clean_outputs.get("s3_bucket_name") or req.application_name),
                resource_type=req.resource_type,
                aws_region=req.aws_region,
                environment=req.environment,
                resource_status=res_status,
                endpoint_or_ip=str(endpoint),
                spec_summary=summary,
                created_at=now,
            )
        )

    _append_log(
        db,
        request_id=req.id,
        deployment_id=deployment.id,
        stage="Verification",
        level="SUCCESS",
        status_val="DEPLOYED",
        message=f"Terraform apply succeeded. Outputs saved to PostgreSQL ({aws_resource_ids.get('resource_arn') or deployment.id}).",
    )
    db.add(
        AuditLog(
            user_id=deployment.approved_for_apply_by_id,
            actor_name="Terraform Worker",
            actor_role="admin",
            action="DEPLOYMENT_SUCCEEDED",
            target=deployment.id,
            description=f"Provisioned {req.resource_type} ({req.application_name}) in {req.aws_region}.",
            severity="info",
            timestamp=now,
        )
    )
    db.commit()
    db.refresh(deployment)
    return deployment


def cancel_deployment(
    db: Session,
    deployment_id: str,
    admin: User,
) -> ProvisioningDeployment:
    deployment = (
        db.query(ProvisioningDeployment)
        .options(joinedload(ProvisioningDeployment.request))
        .filter(ProvisioningDeployment.id == deployment_id)
        .first()
    )
    if not deployment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Deployment '{deployment_id}' not found.",
        )

    if deployment.terraform_status not in {"QUEUED", "PLAN_REVIEW"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel deployment in '{deployment.terraform_status}' state.",
        )

    now = datetime.now(timezone.utc)
    deployment.terraform_status = "CANCELLED"
    deployment.completed_at = now
    deployment.request.deployment_status = "CANCELLED"

    _append_log(
        db,
        request_id=deployment.request_id,
        deployment_id=deployment.id,
        stage="Approval",
        level="WARN",
        status_val="CANCELLED",
        message=f"Deployment cancelled by {admin.full_name} before apply.",
    )
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="DEPLOYMENT_CANCELLED",
            target=deployment.id,
            description=f"Cancelled deployment {deployment.id} for request {deployment.request_id}.",
            severity="warning",
            timestamp=now,
        )
    )
    db.commit()
    db.refresh(deployment)
    return deployment


def destroy_provisioned_resource(
    db: Session,
    resource_id: str,
    admin: User,
    runner: TerraformRunner | None = None,
) -> InfraResourceResponse:
    """Safely decommission provisioned AWS resources using `terraform destroy` and update inventory."""
    resource = (
        db.query(InfraResource)
        .options(joinedload(InfraResource.owner), joinedload(InfraResource.request))
        .filter(InfraResource.id == resource_id)
        .first()
    )
    if not resource:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Resource '{resource_id}' not found.",
        )

    if resource.resource_status in {"Terminated", "Deleted"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Resource '{resource.resource_name}' is already {resource.resource_status}.",
        )

    deployment = (
        db.query(ProvisioningDeployment)
        .filter(ProvisioningDeployment.request_id == resource.request_id)
        .order_by(ProvisioningDeployment.created_at.desc())
        .first()
    )
    if not deployment:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No Terraform deployment metadata found for this resource.",
        )

    settings = get_settings()
    job_dir = Path(settings.terraform_jobs_dir) / deployment.id
    tfvars_path = job_dir / "terraform.tfvars.json"

    if settings.terraform_execution_mode != "mock":
        if deployment.state_bucket and not job_dir.exists():
            req_with_dev = (
                db.query(InfraRequest)
                .options(joinedload(InfraRequest.developer))
                .filter(InfraRequest.id == resource.request_id)
                .first()
            )
            if req_with_dev:
                job_dir, tfvars_path = prepare_job_workspace(req_with_dev, deployment)
        elif not deployment.state_bucket and not (job_dir / "terraform.tfstate").exists():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Terraform local state file was not found on disk; cannot run terraform destroy safely.",
            )

    tf_runner = runner or TerraformRunner()
    result = tf_runner.run_destroy(
        job_dir=job_dir,
        tfvars_path=tfvars_path,
        state_bucket=deployment.state_bucket,
        state_key=deployment.state_key,
        state_region=settings.terraform_state_region,
    )

    now = datetime.now(timezone.utc)
    if not result.success:
        _append_log(
            db,
            request_id=resource.request_id,
            deployment_id=deployment.id,
            stage="Decommission",
            level="ERROR",
            status_val=deployment.terraform_status,
            message=f"Terraform destroy failed: {result.error_category or result.summary}\n{result.output[:1200]}",
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=result.error_category or result.summary,
        )

    resource.resource_status = "Terminated"
    _append_log(
        db,
        request_id=resource.request_id,
        deployment_id=deployment.id,
        stage="Decommission",
        level="WARN",
        status_val=deployment.terraform_status,
        message=f"Admin {admin.full_name} ran terraform destroy. AWS resources decommissioned cleanly.",
    )
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="RESOURCE_DESTROYED",
            target=resource.aws_resource_identifier,
            description=(
                f"Decommissioned {resource.resource_type} '{resource.resource_name}' "
                f"({resource.aws_resource_identifier}) via terraform destroy."
            ),
            severity="warning",
            timestamp=now,
        )
    )
    db.commit()
    db.refresh(resource)
    return InfraResourceResponse.from_orm_resource(resource)

