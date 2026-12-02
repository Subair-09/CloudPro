from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from ..core.database import get_db
from ..models.platform import User
from ..schemas.requests import (
    CreateInfraRequestPayload,
    InfraRequestResponse,
    PaginatedRequestsResponse,
)
from ..services.auth_service import get_current_user, require_developer
from ..services.request_service import (
    create_infrastructure_request,
    get_request_detail,
    list_requests,
)

router = APIRouter(prefix="/api/requests", tags=["Infrastructure Requests"])


@router.post("", response_model=InfraRequestResponse, status_code=status.HTTP_201_CREATED)
def submit_request(
    payload: CreateInfraRequestPayload,
    current_user: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> InfraRequestResponse:
    return create_infrastructure_request(db, current_user, payload)


@router.get("", response_model=PaginatedRequestsResponse)
def list_my_requests(
    status_filter: str | None = Query(default=None, alias="status"),
    environment: str | None = Query(default=None),
    resource_type: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> PaginatedRequestsResponse:
    return list_requests(
        db,
        developer_id=current_user.id,
        deployment_status=status_filter,
        environment=environment,
        resource_type=resource_type,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.get("/{request_id}", response_model=InfraRequestResponse)
def get_single_request(
    request_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InfraRequestResponse:
    return get_request_detail(db, request_id, current_user)
