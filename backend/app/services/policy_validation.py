from fastapi import HTTPException
from sqlalchemy.orm import Session
from ..models.platform import AllowedInstanceType, InfraRequest, ResourcePolicy
from ..schemas.requests import CreateInfraRequestPayload


def validate_request_against_policies(
    db: Session,
    payload: CreateInfraRequestPayload,
    *,
    developer_id: str | None = None,
    exclude_request_id: str | None = None,
) -> ResourcePolicy:
    """Enforce server-side region, instance type, storage limit, S3 tier, RDS availability, and per-env/per-dev quotas."""
    policy = (
        db.query(ResourcePolicy)
        .filter(ResourcePolicy.environment == payload.environment)
        .first()
    )
    if not policy:
        raise HTTPException(
            status_code=400,
            detail=f"No active resource policy configured for environment '{payload.environment}'.",
        )

    if payload.region not in (policy.allowed_regions or []):
        raise HTTPException(
            status_code=422,
            detail=(
                f"AWS region '{payload.region}' is not approved for {payload.environment}. "
                f"Allowed regions: {', '.join(policy.allowed_regions or [])}."
            ),
        )

    # RDS availability rule
    if payload.resourceType == "RDS" and not policy.rds_enabled:
        raise HTTPException(
            status_code=422,
            detail=f"RDS provisioning is currently disabled by policy for {payload.environment}.",
        )

    # Check active/pending/approved resource counts against environment quota
    env_query = db.query(InfraRequest).filter(
        InfraRequest.environment == payload.environment,
        InfraRequest.resource_type == payload.resourceType,
        InfraRequest.approval_status.in_(["PENDING_APPROVAL", "PENDING", "APPROVED"]),
    )
    if exclude_request_id:
        env_query = env_query.filter(InfraRequest.id != exclude_request_id)
    active_count = env_query.count()

    quota_limit = {
        "EC2": policy.max_ec2_instances,
        "S3": policy.max_s3_buckets,
        "RDS": policy.max_rds_databases,
    }[payload.resourceType]

    if active_count >= quota_limit:
        raise HTTPException(
            status_code=422,
            detail=(
                f"{payload.environment} quota exceeded for {payload.resourceType} "
                f"({active_count}/{quota_limit} in use or pending)."
            ),
        )

    # Per-developer quota enforcement
    if developer_id:
        dev_query = db.query(InfraRequest).filter(
            InfraRequest.developer_id == developer_id,
            InfraRequest.environment == payload.environment,
            InfraRequest.approval_status.in_(["PENDING_APPROVAL", "PENDING", "APPROVED"]),
        )
        if exclude_request_id:
            dev_query = dev_query.filter(InfraRequest.id != exclude_request_id)
        dev_count = dev_query.count()
        if dev_count >= policy.max_resources_per_developer:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Developer quota exceeded in {payload.environment}: "
                    f"{dev_count}/{policy.max_resources_per_developer} active or pending resources."
                ),
            )

    # Check storage ceiling & service-specific restrictions
    if payload.spec.kind == "EC2":
        requested_storage = payload.spec.storageSizeGb
        instance_sku = payload.spec.instanceType
        if requested_storage > policy.max_ebs_storage_gb:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Requested EBS volume ({requested_storage} GB) exceeds the "
                    f"{payload.environment} EBS limit of {policy.max_ebs_storage_gb} GB."
                ),
            )
    elif payload.spec.kind == "RDS":
        requested_storage = payload.spec.storageSizeGb
        instance_sku = payload.spec.instanceSize
    else:
        requested_storage = payload.spec.storageRequirementGb
        instance_sku = None
        allowed_tiers = policy.allowed_s3_tiers or []
        if allowed_tiers and payload.spec.storageTier not in allowed_tiers:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"S3 storage tier '{payload.spec.storageTier}' is not permitted in {payload.environment}. "
                    f"Allowed tiers: {', '.join(allowed_tiers)}."
                ),
            )

    if requested_storage > policy.max_storage_gb:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Requested storage ({requested_storage} GB) exceeds the "
                f"{payload.environment} policy limit of {policy.max_storage_gb} GB."
            ),
        )

    # Validate EC2 / RDS instance SKU against AllowedInstanceType policy
    if instance_sku is not None:
        allowed_sku = (
            db.query(AllowedInstanceType)
            .filter(
                AllowedInstanceType.resource_type == payload.resourceType,
                AllowedInstanceType.instance_type == instance_sku,
            )
            .first()
        )
        if not allowed_sku or not allowed_sku.enabled:
            raise HTTPException(
                status_code=422,
                detail=f"Instance type '{instance_sku}' is not approved for {payload.resourceType}.",
            )
        if payload.environment not in (allowed_sku.allowed_environments or []):
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Instance type '{instance_sku}' is restricted and cannot be used in "
                    f"{payload.environment}."
                ),
            )

    return policy
