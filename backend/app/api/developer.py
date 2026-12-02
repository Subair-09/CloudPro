from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..core.database import get_db
from ..models.platform import User
from ..schemas.admin import DeveloperDashboardResponse, PoliciesResponse
from ..services.admin_service import get_developer_dashboard, get_policies
from ..services.auth_service import require_developer

router = APIRouter(prefix="/api/developer", tags=["Developer"])


@router.get("/dashboard", response_model=DeveloperDashboardResponse)
def developer_dashboard(
    current_user: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> DeveloperDashboardResponse:
    return get_developer_dashboard(db, current_user)


@router.get("/policies", response_model=PoliciesResponse)
def developer_visible_policies(
    _: User = Depends(require_developer),
    db: Session = Depends(get_db),
) -> PoliciesResponse:
    """Expose read-only quotas & allowed instance SKUs so the request form validates cleanly."""
    return get_policies(db)
