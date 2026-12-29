from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from schemas.health import HealthResponse
from services.health_service import check_database_health

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def get_health(db: Session = Depends(get_db)) -> HealthResponse:
    """Public health check endpoint delegating all DB verification to health_service."""
    return check_database_health(db)
