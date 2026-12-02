from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from ..core.database import get_db
from ..models.platform import User
from ..schemas.admin import AwsSyncResponse, InfraResourceResponse
from ..schemas.requests import PaginatedRequestsResponse
from ..services.admin_service import list_resources
from ..services.auth_service import require_developer
from ..services.aws_monitoring_service import sync_aws_inventory_status
from ..services.request_service import list_requests

router = APIRouter(prefix="/api", tags=["Developer Infrastructure"])


@router.get("/infrastructure", response_model=list[InfraResourceResponse])
def my_infrastructure(
    resource_type: str | None = Query(default=None),
    environment: str | None = Query(default=None),
    search: str | None = Query(default=None),
    current_user: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> list[InfraResourceResponse]:
    return list_resources(
        db,
        owner_id=current_user.id,
        resource_type=resource_type,
        environment=environment,
        search=search,
    )


@router.post("/infrastructure/sync-aws", response_model=AwsSyncResponse)
def sync_my_infrastructure(
    current_user: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> AwsSyncResponse:
    return sync_aws_inventory_status(db, owner_id=current_user.id, actor=current_user)


@router.get("/deployments", response_model=PaginatedRequestsResponse)
def my_deployments(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> PaginatedRequestsResponse:
    return list_requests(
        db,
        developer_id=current_user.id,
        page=page,
        page_size=page_size,
    )
