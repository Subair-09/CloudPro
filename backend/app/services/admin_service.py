from datetime import datetime, timezone
from uuid import uuid4
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload
from ..core.security import hash_password
from ..models.platform import (
    AllowedInstanceType,
    AuditLog,
    InfraRequest,
    InfraResource,
    RefreshToken,
    ResourcePolicy,
    User,
)
from ..schemas.admin import (
    ActivityItemResponse,
    AdminDashboardResponse,
    AllowedInstancePolicySchema,
    AuditLogResponse,
    ChartPointResponse,
    DeveloperDashboardResponse,
    EnvironmentQuotaSchema,
    InfraResourceResponse,
    PoliciesResponse,
    UpdatePoliciesPayload,
)
from ..schemas.auth import CreateDeveloperRequest, UserResponse


def _make_initials(full_name: str) -> str:
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "US"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()


def _audit_to_activity(entry: AuditLog) -> ActivityItemResponse:
    category_map = {
        "REQUEST_APPROVED": "approved",
        "REQUEST_REJECTED": "rejected",
        "REQUEST_SUBMITTED": "pending",
        "DEVELOPER_CREATED": "user",
        "DEPLOYMENT_FAILED": "failed",
    }
    request_id = entry.target if entry.target.startswith("CP-") else None
    return ActivityItemResponse(
        id=entry.id,
        title=f"{entry.action.replace('_', ' ').title()}: {entry.target}",
        subtitle=entry.description,
        timestamp=entry.timestamp,
        category=category_map.get(entry.action, "info"),
        requestId=request_id,
    )


def get_developer_dashboard(db: Session, developer: User) -> DeveloperDashboardResponse:
    my_requests = (
        db.query(InfraRequest)
        .filter(InfraRequest.developer_id == developer.id)
        .all()
    )
    total_resources = (
        db.query(InfraResource)
        .filter(InfraResource.owner_id == developer.id)
        .count()
    )
    active_deployments = sum(
        1
        for r in my_requests
        if r.deployment_status in {"QUEUED", "PLANNING", "PLAN_REVIEW", "APPLYING", "DEPLOYING"}
    )
    pending_requests = sum(
        1 for r in my_requests if r.approval_status in {"PENDING_APPROVAL", "PENDING"}
    )
    failed_deployments = sum(1 for r in my_requests if r.deployment_status == "FAILED")

    my_req_ids = {r.id for r in my_requests}
    audits = (
        db.query(AuditLog)
        .order_by(AuditLog.timestamp.desc())
        .limit(20)
        .all()
    )
    relevant_activities = [
        _audit_to_activity(a)
        for a in audits
        if a.user_id == developer.id or a.target in my_req_ids
    ][:6]

    return DeveloperDashboardResponse(
        totalResources=total_resources,
        activeDeployments=active_deployments,
        pendingRequests=pending_requests,
        failedDeployments=failed_deployments,
        recentActivities=relevant_activities,
    )


def get_admin_dashboard(db: Session) -> AdminDashboardResponse:
    all_requests = db.query(InfraRequest).all()
    all_resources = db.query(InfraResource).all()

    pending_count = sum(
        1 for r in all_requests if r.approval_status in {"PENDING_APPROVAL", "PENDING"}
    )
    approved_count = sum(1 for r in all_requests if r.approval_status == "APPROVED")
    rejected_count = sum(1 for r in all_requests if r.approval_status == "REJECTED")
    active_count = sum(
        1
        for r in all_requests
        if r.deployment_status in {"QUEUED", "PLANNING", "PLAN_REVIEW", "APPLYING", "DEPLOYING"}
    )
    failed_count = sum(1 for r in all_requests if r.deployment_status == "FAILED")

    ec2_count = sum(1 for r in all_resources if r.resource_type == "EC2")
    s3_count = sum(1 for r in all_resources if r.resource_type == "S3")
    rds_count = sum(1 for r in all_resources if r.resource_type == "RDS")
    regions_in_use = len({r.aws_region for r in all_resources} | {r.aws_region for r in all_requests})

    audits = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(6).all()

    # Build lightweight chart trend summary from live DB counts
    total_reqs = len(all_requests)
    chart = [
        ChartPointResponse(dateLabel="Day -6", requests=max(0, total_reqs), approved=approved_count, failed=failed_count),
        ChartPointResponse(dateLabel="Day -4", requests=max(0, total_reqs), approved=approved_count, failed=failed_count),
        ChartPointResponse(dateLabel="Day -2", requests=max(0, total_reqs), approved=approved_count, failed=failed_count),
        ChartPointResponse(dateLabel="Today", requests=total_reqs, approved=approved_count, failed=failed_count),
    ]

    return AdminDashboardResponse(
        totalResources=len(all_resources),
        activeDeployments=active_count,
        pendingRequests=pending_count,
        approvedRequests=approved_count,
        rejectedRequests=rejected_count,
        failedDeployments=failed_count,
        ec2Count=ec2_count,
        s3Count=s3_count,
        rdsCount=rds_count,
        regionsInUse=regions_in_use,
        chartData=chart,
        recentActivities=[_audit_to_activity(a) for a in audits],
    )


def list_resources(
    db: Session,
    *,
    owner_id: str | None = None,
    resource_type: str | None = None,
    environment: str | None = None,
    search: str | None = None,
) -> list[InfraResourceResponse]:
    query = db.query(InfraResource).options(joinedload(InfraResource.owner))
    if owner_id:
        query = query.filter(InfraResource.owner_id == owner_id)
    if resource_type:
        query = query.filter(InfraResource.resource_type == resource_type.upper())
    if environment:
        query = query.filter(InfraResource.environment == environment)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            InfraResource.resource_name.ilike(term)
            | InfraResource.aws_region.ilike(term)
            | InfraResource.aws_resource_identifier.ilike(term)
        )
    rows = query.order_by(InfraResource.created_at.desc()).all()
    return [InfraResourceResponse.from_orm_resource(r) for r in rows]


def list_developers(db: Session) -> list[UserResponse]:
    users = (
        db.query(User)
        .order_by(User.created_at.desc())
        .all()
    )
    return [UserResponse.from_orm_user(u) for u in users]


def create_developer_account(
    db: Session,
    payload: CreateDeveloperRequest,
    admin: User,
) -> UserResponse:
    normalized_email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An account with email '{normalized_email}' already exists.",
        )

    tag_value = (payload.role_tag or payload.job_title or "Software Developer").strip()
    title_value = payload.job_title.strip() if payload.job_title else tag_value
    if not payload.role_tag and title_value:
        tag_value = title_value
    elif payload.role_tag and payload.job_title == "Software Developer":
        title_value = tag_value

    now = datetime.now(timezone.utc)
    new_user = User(
        id=f"usr-{uuid4().hex[:10]}",
        full_name=payload.full_name.strip(),
        email=normalized_email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        account_status="active",
        team=payload.team.strip(),
        job_title=title_value,
        specialty_tag=tag_value,
        must_change_password=payload.must_change_password,
        avatar_initials=_make_initials(payload.full_name),
        created_at=now,
        last_active_at=now,
    )
    db.add(new_user)
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="USER_CREATED",
            target=new_user.email,
            description=(
                f"Super Admin {admin.full_name} provisioned {new_user.role} account "
                f"for {new_user.full_name} [Tag: {tag_value}, Team: {new_user.team}]"
                + (" (password reset required on first login)." if payload.must_change_password else ".")
            ),
            severity="info",
            timestamp=now,
        )
    )
    db.commit()
    db.refresh(new_user)
    return UserResponse.from_orm_user(new_user)


def update_user_tag(
    db: Session,
    user_id: str,
    role_tag: str,
    team: str | None,
    admin: User,
) -> UserResponse:
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found.",
        )

    cleaned_tag = role_tag.strip()
    target.specialty_tag = cleaned_tag
    target.job_title = cleaned_tag
    if team is not None and team.strip():
        target.team = team.strip()

    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="USER_TAG_UPDATED",
            target=target.email,
            description=f"{admin.full_name} assigned engineering tag '{cleaned_tag}' to {target.full_name}.",
            severity="info",
        )
    )
    db.commit()
    db.refresh(target)
    return UserResponse.from_orm_user(target)


def reset_user_temporary_password(
    db: Session,
    user_id: str,
    temporary_password: str,
    must_change_password: bool,
    admin: User,
) -> UserResponse:
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found.",
        )

    target.hashed_password = hash_password(temporary_password)
    target.must_change_password = must_change_password
    db.query(RefreshToken).filter(
        RefreshToken.user_id == target.id,
        RefreshToken.revoked.is_(False),
    ).update({"revoked": True})

    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="ADMIN_ISSUED_TEMP_PASSWORD",
            target=target.email,
            description=(
                f"{admin.full_name} issued a temporary password for {target.full_name}"
                + (" (reset required at next sign-in)." if must_change_password else ".")
            ),
            severity="warning",
        )
    )
    db.commit()
    db.refresh(target)
    return UserResponse.from_orm_user(target)


def update_user_status(
    db: Session,
    user_id: str,
    new_status: str,
    admin: User,
) -> UserResponse:
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found.",
        )
    if target.role == "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrator accounts cannot be suspended via developer management.",
        )

    target.account_status = new_status
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="DEVELOPER_SUSPENDED" if new_status == "suspended" else "DEVELOPER_REACTIVATED",
            target=target.email,
            description=f"{admin.full_name} changed {target.full_name}'s status to {new_status}.",
            severity="warning" if new_status == "suspended" else "info",
        )
    )
    db.commit()
    db.refresh(target)
    return UserResponse.from_orm_user(target)


def list_audit_logs(
    db: Session,
    *,
    action: str | None = None,
    page: int = 1,
    page_size: int = 100,
) -> list[AuditLogResponse]:
    query = db.query(AuditLog)
    if action:
        query = query.filter(AuditLog.action == action)
    rows = (
        query.order_by(AuditLog.timestamp.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return [AuditLogResponse.from_orm_audit(r) for r in rows]


def get_policies(db: Session) -> PoliciesResponse:
    policies = db.query(ResourcePolicy).all()
    instances = db.query(AllowedInstanceType).order_by(AllowedInstanceType.id).all()
    active_requests = (
        db.query(InfraRequest)
        .filter(InfraRequest.approval_status.in_(["PENDING_APPROVAL", "PENDING", "APPROVED"]))
        .all()
    )

    env_order = {"Development": 0, "Staging": 1, "Production": 2}
    policies.sort(key=lambda p: env_order.get(p.environment, 99))

    quota_schemas: list[EnvironmentQuotaSchema] = []
    for p in policies:
        env_reqs = [r for r in active_requests if r.environment == p.environment]
        quota_schemas.append(
            EnvironmentQuotaSchema(
                environment=p.environment,  # type: ignore[arg-type]
                maxEc2Instances=p.max_ec2_instances,
                maxS3Buckets=p.max_s3_buckets,
                maxRdsDatabases=p.max_rds_databases,
                maxStorageGb=p.max_storage_gb,
                maxEbsStorageGb=p.max_ebs_storage_gb,
                maxResourcesPerDeveloper=p.max_resources_per_developer,
                allowedRegions=p.allowed_regions or [],
                allowedS3Tiers=p.allowed_s3_tiers or [],
                rdsEnabled=p.rds_enabled,
                currentEc2Count=sum(1 for r in env_reqs if r.resource_type == "EC2"),
                currentS3Count=sum(1 for r in env_reqs if r.resource_type == "S3"),
                currentRdsCount=sum(1 for r in env_reqs if r.resource_type == "RDS"),
                requireAdminApproval=p.require_admin_approval,
                requireProductionDoubleApproval=p.require_production_double_approval,
            )
        )

    instance_schemas = [
        AllowedInstancePolicySchema(
            id=i.id,
            resourceType=i.resource_type,  # type: ignore[arg-type]
            instanceType=i.instance_type,
            vcpu=i.vcpu,
            memoryGb=i.memory_gb,
            allowedEnvironments=i.allowed_environments or [],  # type: ignore[arg-type]
            enabled=i.enabled,
            estimatedHourlyUsd=i.estimated_hourly_usd,
        )
        for i in instances
    ]

    return PoliciesResponse(quotas=quota_schemas, allowedInstances=instance_schemas)


def update_policies(
    db: Session,
    payload: UpdatePoliciesPayload,
    admin: User,
) -> PoliciesResponse:
    if not payload.quota and not payload.instancePolicy:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either quota or instancePolicy updates.",
        )

    if payload.quota:
        q = payload.quota
        policy = (
            db.query(ResourcePolicy)
            .filter(ResourcePolicy.environment == q.environment)
            .first()
        )
        if not policy:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Policy for environment '{q.environment}' not found.",
            )
        policy.max_ec2_instances = q.maxEc2Instances
        policy.max_s3_buckets = q.maxS3Buckets
        policy.max_rds_databases = q.maxRdsDatabases
        policy.max_storage_gb = q.maxStorageGb
        if q.maxEbsStorageGb is not None:
            policy.max_ebs_storage_gb = q.maxEbsStorageGb
        if q.maxResourcesPerDeveloper is not None:
            policy.max_resources_per_developer = q.maxResourcesPerDeveloper
        if q.allowedRegions is not None:
            policy.allowed_regions = q.allowedRegions
        if q.allowedS3Tiers is not None:
            policy.allowed_s3_tiers = q.allowedS3Tiers
        if q.rdsEnabled is not None:
            policy.rds_enabled = q.rdsEnabled
        policy.require_admin_approval = q.requireAdminApproval
        if q.requireProductionDoubleApproval is not None:
            policy.require_production_double_approval = q.requireProductionDoubleApproval

        db.add(
            AuditLog(
                user_id=admin.id,
                actor_name=admin.full_name,
                actor_role=admin.role,
                action="QUOTA_UPDATED",
                target=q.environment,
                description=(
                    f"Updated {q.environment} quota (EC2={q.maxEc2Instances}, "
                    f"S3={q.maxS3Buckets}, RDS={q.maxRdsDatabases}, Storage={q.maxStorageGb} GB)."
                ),
                severity="info",
            )
        )

    if payload.instancePolicy:
        ip = payload.instancePolicy
        inst = (
            db.query(AllowedInstanceType)
            .filter(AllowedInstanceType.id == ip.id)
            .first()
        )
        if not inst:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Instance policy '{ip.id}' not found.",
            )
        inst.enabled = ip.enabled
        if ip.allowedEnvironments is not None:
            inst.allowed_environments = list(ip.allowedEnvironments)

        db.add(
            AuditLog(
                user_id=admin.id,
                actor_name=admin.full_name,
                actor_role=admin.role,
                action="INSTANCE_POLICY_UPDATED",
                target=inst.instance_type,
                description=(
                    f"{'Enabled' if inst.enabled else 'Disabled'} "
                    f"{inst.resource_type} instance type {inst.instance_type}."
                ),
                severity="info",
            )
        )

    db.commit()
    return get_policies(db)
