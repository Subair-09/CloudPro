from datetime import datetime, timezone
from uuid import uuid4
from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from ..models.platform import AuditLog, DeploymentLog, InfraRequest, User
from ..schemas.requests import (
    CreateInfraRequestPayload,
    InfraRequestResponse,
    PaginatedRequestsResponse,
)
from ..worker.tasks import dispatch_plan_job
from .policy_validation import validate_request_against_policies
from .provisioning_service import create_deployment_job


def _generate_request_id(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    count = db.query(func.count(InfraRequest.id)).scalar() or 0
    seq = count + 1
    candidate = f"CP-{year}-{seq:04d}"
    while db.query(InfraRequest).filter(InfraRequest.id == candidate).first():
        seq += 1
        candidate = f"CP-{year}-{seq:04d}"
    return candidate


def _extract_application_name(payload: CreateInfraRequestPayload) -> str:
    if payload.spec.kind == "EC2":
        return payload.spec.applicationName
    if payload.spec.kind == "S3":
        return payload.spec.bucketName
    return payload.spec.databaseName


def create_infrastructure_request(
    db: Session,
    developer: User,
    payload: CreateInfraRequestPayload,
) -> InfraRequestResponse:
    validate_request_against_policies(db, payload, developer_id=developer.id)

    request_id = _generate_request_id(db)
    app_name = _extract_application_name(payload)
    now = datetime.now(timezone.utc)

    req = InfraRequest(
        id=request_id,
        developer_id=developer.id,
        application_name=app_name,
        resource_type=payload.resourceType,
        environment=payload.environment,
        aws_region=payload.region,
        resource_config=payload.spec.model_dump(),
        business_justification=payload.businessJustification,
        approval_status="PENDING_APPROVAL",
        deployment_status="PENDING_APPROVAL",
        created_at=now,
        updated_at=now,
    )
    db.add(req)
    db.flush()

    db.add_all(
        [
            DeploymentLog(
                id=f"log-{uuid4().hex[:10]}",
                request_id=request_id,
                stage="Validation",
                level="INFO",
                deployment_status="PENDING_APPROVAL",
                log_message=(
                    f"Validated {payload.resourceType} request schema and policies for "
                    f"{payload.environment} ({payload.region})."
                ),
                timestamp=now,
            ),
            DeploymentLog(
                id=f"log-{uuid4().hex[:10]}",
                request_id=request_id,
                stage="Approval",
                level="WARN",
                deployment_status="PENDING_APPROVAL",
                log_message=(
                    "Request saved in PostgreSQL with status PENDING_APPROVAL. "
                    "Awaiting Super Admin review before Terraform planning."
                ),
                timestamp=now,
            ),
        ]
    )

    db.add(
        AuditLog(
            user_id=developer.id,
            actor_name=developer.full_name,
            actor_role=developer.role,
            action="REQUEST_SUBMITTED",
            target=request_id,
            description=(
                f"Submitted {payload.resourceType} request for {app_name} "
                f"({payload.environment}, {payload.region})."
            ),
            severity="info",
            timestamp=now,
        )
    )

    db.commit()
    return get_request_detail(db, request_id, developer)


def list_requests(
    db: Session,
    *,
    developer_id: str | None = None,
    approval_status: str | None = None,
    deployment_status: str | None = None,
    environment: str | None = None,
    resource_type: str | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 50,
) -> PaginatedRequestsResponse:
    query = db.query(InfraRequest).options(
        joinedload(InfraRequest.developer),
        joinedload(InfraRequest.reviewed_by),
        joinedload(InfraRequest.resource),
        joinedload(InfraRequest.deployments),
        joinedload(InfraRequest.logs),
    )

    if developer_id:
        query = query.filter(InfraRequest.developer_id == developer_id)
    if approval_status:
        norm = approval_status.upper()
        if norm in {"PENDING", "PENDING_APPROVAL"}:
            query = query.filter(InfraRequest.approval_status.in_(["PENDING", "PENDING_APPROVAL"]))
        else:
            query = query.filter(InfraRequest.approval_status == norm)
    if deployment_status:
        query = query.filter(InfraRequest.deployment_status == deployment_status.upper())
    if environment:
        query = query.filter(InfraRequest.environment == environment)
    if resource_type:
        query = query.filter(InfraRequest.resource_type == resource_type.upper())
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            InfraRequest.id.ilike(term)
            | InfraRequest.application_name.ilike(term)
            | InfraRequest.aws_region.ilike(term)
        )

    total = query.count()
    rows = (
        query.order_by(InfraRequest.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return PaginatedRequestsResponse(
        items=[InfraRequestResponse.from_orm_request(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


def get_request_detail(
    db: Session,
    request_id: str,
    current_user: User,
) -> InfraRequestResponse:
    req = (
        db.query(InfraRequest)
        .options(
            joinedload(InfraRequest.developer),
            joinedload(InfraRequest.reviewed_by),
            joinedload(InfraRequest.resource),
            joinedload(InfraRequest.deployments),
            joinedload(InfraRequest.logs),
        )
        .filter(InfraRequest.id == request_id)
        .first()
    )
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Infrastructure request '{request_id}' not found.",
        )

    if current_user.role != "admin" and req.developer_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access another developer's request.",
        )

    return InfraRequestResponse.from_orm_request(req)


def approve_request(
    db: Session,
    request_id: str,
    admin: User,
) -> InfraRequestResponse:
    req = (
        db.query(InfraRequest)
        .options(joinedload(InfraRequest.developer))
        .filter(InfraRequest.id == request_id)
        .first()
    )
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Infrastructure request '{request_id}' not found.",
        )

    if req.approval_status == "REJECTED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Rejected requests cannot be approved. Submit a new request instead.",
        )
    if req.approval_status not in {"PENDING", "PENDING_APPROVAL"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Request '{request_id}' has already been reviewed ({req.approval_status}).",
        )

    # Re-validate against latest policies before approving
    recheck_payload = CreateInfraRequestPayload(
        resourceType=req.resource_type,  # type: ignore[arg-type]
        environment=req.environment,  # type: ignore[arg-type]
        region=req.aws_region,
        businessJustification=req.business_justification,
        spec=req.resource_config,  # type: ignore[arg-type]
    )
    validate_request_against_policies(
        db,
        recheck_payload,
        developer_id=req.developer_id,
        exclude_request_id=req.id,
    )

    now = datetime.now(timezone.utc)
    req.approval_status = "APPROVED"
    req.deployment_status = "APPROVED"
    req.reviewed_by_id = admin.id
    req.reviewed_at = now
    req.updated_at = now

    db.add(
        DeploymentLog(
            id=f"log-{uuid4().hex[:10]}",
            request_id=req.id,
            stage="Approval",
            level="SUCCESS",
            deployment_status="APPROVED",
            log_message=f"Approved by {admin.full_name}. Enqueueing Terraform planning job.",
            timestamp=now,
        )
    )
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="REQUEST_APPROVED",
            target=req.id,
            description=(
                f"Approved {req.resource_type} request {req.application_name} "
                f"({req.environment}) and created provisioning job."
            ),
            severity="info",
            timestamp=now,
        )
    )
    db.flush()
    deployment = create_deployment_job(db, req, admin, commit=False)
    req_id = req.id
    dep_id = deployment.id
    db.commit()

    dispatch_plan_job(dep_id)
    db.expire_all()
    return get_request_detail(db, req_id, admin)


def reject_request(
    db: Session,
    request_id: str,
    admin: User,
    reason: str,
) -> InfraRequestResponse:
    req = db.query(InfraRequest).filter(InfraRequest.id == request_id).first()
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Infrastructure request '{request_id}' not found.",
        )

    if req.approval_status not in {"PENDING", "PENDING_APPROVAL"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Request '{request_id}' has already been reviewed ({req.approval_status}).",
        )

    # Re-validate against latest policies before approving
    recheck_payload = CreateInfraRequestPayload(
        resourceType=req.resource_type,  # type: ignore[arg-type]
        environment=req.environment,  # type: ignore[arg-type]
        region=req.aws_region,
        businessJustification=req.business_justification,
        spec=req.resource_config,  # type: ignore[arg-type]
    )
    validate_request_against_policies(
        db,
        recheck_payload,
        developer_id=req.developer_id,
        exclude_request_id=req.id,
    )

    now = datetime.now(timezone.utc)
    req.approval_status = "REJECTED"
    req.deployment_status = "REJECTED"
    req.reviewed_by_id = admin.id
    req.reviewed_at = now
    req.rejection_reason = reason.strip()
    req.updated_at = now

    db.add(
        DeploymentLog(
            id=f"log-{uuid4().hex[:10]}",
            request_id=req.id,
            stage="Approval",
            level="ERROR",
            deployment_status="REJECTED",
            log_message=f"Rejected by {admin.full_name}: {req.rejection_reason}",
            timestamp=now,
        )
    )
    db.add(
        AuditLog(
            user_id=admin.id,
            actor_name=admin.full_name,
            actor_role=admin.role,
            action="REQUEST_REJECTED",
            target=req.id,
            description=f"Rejected {req.application_name}: {req.rejection_reason}",
            severity="warning",
            timestamp=now,
        )
    )

    db.commit()
    return get_request_detail(db, req.id, admin)
