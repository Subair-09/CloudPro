from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from ..core.database import get_db
from ..models.platform import ProvisioningDeployment, User
from ..schemas.admin import (
    AdminDashboardResponse,
    AdminResetUserPasswordPayload,
    AuditLogResponse,
    AwsSyncResponse,
    InfraResourceResponse,
    PoliciesResponse,
    UpdatePoliciesPayload,
    UpdateUserStatusPayload,
    UpdateUserTagPayload,
)
from ..schemas.auth import CreateDeveloperRequest, UserResponse
from ..schemas.requests import (
    DeploymentJobResponse,
    InfraRequestResponse,
    PaginatedRequestsResponse,
    RejectRequestPayload,
)
from ..services.admin_service import (
    create_developer_account,
    get_admin_dashboard,
    get_policies,
    list_audit_logs,
    list_developers,
    list_resources,
    reset_user_temporary_password,
    update_policies,
    update_user_status,
    update_user_tag,
)
from ..services.auth_service import require_admin
from ..services.aws_monitoring_service import sync_aws_inventory_status
from ..services.provisioning_service import (
    authorize_deployment_apply,
    cancel_deployment,
    destroy_provisioned_resource,
    retry_failed_deployment,
)
from ..services.request_service import approve_request, list_requests, reject_request
from ..worker.tasks import dispatch_apply_job, dispatch_plan_job

router = APIRouter(prefix="/api/admin", tags=["Administrator"])


@router.get("/dashboard", response_model=AdminDashboardResponse)
def admin_dashboard(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminDashboardResponse:
    return get_admin_dashboard(db)


@router.get("/requests", response_model=PaginatedRequestsResponse)
def admin_list_requests(
    approval_status: str | None = Query(default=None),
    deployment_status: str | None = Query(default=None),
    environment: str | None = Query(default=None),
    resource_type: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedRequestsResponse:
    return list_requests(
        db,
        approval_status=approval_status,
        deployment_status=deployment_status,
        environment=environment,
        resource_type=resource_type,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.get("/requests/pending", response_model=PaginatedRequestsResponse)
def admin_pending_requests(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedRequestsResponse:
    return list_requests(
        db,
        approval_status="PENDING_APPROVAL",
        page=page,
        page_size=page_size,
    )


@router.patch("/requests/{request_id}/approve", response_model=InfraRequestResponse)
def admin_approve_request(
    request_id: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InfraRequestResponse:
    return approve_request(db, request_id, admin_user)


@router.patch("/requests/{request_id}/reject", response_model=InfraRequestResponse)
def admin_reject_request(
    request_id: str,
    payload: RejectRequestPayload,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InfraRequestResponse:
    return reject_request(db, request_id, admin_user, payload.reason)


@router.get("/deployments", response_model=list[DeploymentJobResponse])
def admin_list_deployments(
    terraform_status: str | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[DeploymentJobResponse]:
    query = db.query(ProvisioningDeployment)
    if terraform_status:
        query = query.filter(
            ProvisioningDeployment.terraform_status == terraform_status.upper()
        )
    rows = query.order_by(ProvisioningDeployment.created_at.desc()).limit(100).all()
    return [DeploymentJobResponse.from_orm_deployment(r) for r in rows]


@router.get("/deployments/{deployment_id}", response_model=DeploymentJobResponse)
def admin_get_deployment(
    deployment_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeploymentJobResponse:
    dep = (
        db.query(ProvisioningDeployment)
        .filter(ProvisioningDeployment.id == deployment_id)
        .first()
    )
    if not dep:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Deployment '{deployment_id}' not found.",
        )
    return DeploymentJobResponse.from_orm_deployment(dep)


@router.post("/deployments/{deployment_id}/apply", response_model=DeploymentJobResponse)
def admin_apply_deployment(
    deployment_id: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeploymentJobResponse:
    dep = authorize_deployment_apply(db, deployment_id, admin_user)
    dispatch_apply_job(dep.id)
    return DeploymentJobResponse.from_orm_deployment(dep)


@router.post("/deployments/{deployment_id}/cancel", response_model=DeploymentJobResponse)
def admin_cancel_deployment(
    deployment_id: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeploymentJobResponse:
    dep = cancel_deployment(db, deployment_id, admin_user)
    return DeploymentJobResponse.from_orm_deployment(dep)


@router.post("/deployments/{deployment_id}/retry", response_model=DeploymentJobResponse)
def admin_retry_deployment(
    deployment_id: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeploymentJobResponse:
    dep = retry_failed_deployment(db, deployment_id, admin_user)
    dispatch_plan_job(dep.id)
    return DeploymentJobResponse.from_orm_deployment(dep)


@router.get("/users", response_model=list[UserResponse])
def admin_list_users(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[UserResponse]:
    return list_developers(db)


@router.post("/users", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def admin_create_developer(
    payload: CreateDeveloperRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    return create_developer_account(db, payload, admin_user)


@router.patch("/users/{user_id}/status", response_model=UserResponse)
def admin_update_user_status(
    user_id: str,
    payload: UpdateUserStatusPayload,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    return update_user_status(db, user_id, payload.status, admin_user)


@router.patch("/users/{user_id}/tag", response_model=UserResponse)
def admin_update_user_tag(
    user_id: str,
    payload: UpdateUserTagPayload,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    return update_user_tag(db, user_id, payload.roleTag, payload.team, admin_user)


@router.post("/users/{user_id}/reset-password", response_model=UserResponse)
def admin_reset_user_password(
    user_id: str,
    payload: AdminResetUserPasswordPayload,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    return reset_user_temporary_password(
        db,
        user_id,
        payload.temporary_password,
        payload.must_change_password,
        admin_user,
    )


@router.get("/infrastructure", response_model=list[InfraResourceResponse])
def admin_infrastructure_inventory(
    resource_type: str | None = Query(default=None),
    environment: str | None = Query(default=None),
    search: str | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[InfraResourceResponse]:
    return list_resources(
        db,
        resource_type=resource_type,
        environment=environment,
        search=search,
    )


@router.post("/infrastructure/sync-aws", response_model=AwsSyncResponse)
def admin_sync_aws_inventory(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AwsSyncResponse:
    return sync_aws_inventory_status(db, actor=admin_user)


@router.post("/infrastructure/{resource_id}/destroy", response_model=InfraResourceResponse)
def admin_destroy_resource(
    resource_id: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InfraResourceResponse:
    return destroy_provisioned_resource(db, resource_id, admin_user)


@router.get("/audit-logs", response_model=list[AuditLogResponse])
def admin_audit_logs(
    action: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=100, ge=1, le=200),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[AuditLogResponse]:
    return list_audit_logs(db, action=action, page=page, page_size=page_size)


@router.get("/policies", response_model=PoliciesResponse)
def admin_get_policies(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PoliciesResponse:
    return get_policies(db)


@router.patch("/policies", response_model=PoliciesResponse)
def admin_update_policies(
    payload: UpdatePoliciesPayload,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PoliciesResponse:
    return update_policies(db, payload, admin_user)
