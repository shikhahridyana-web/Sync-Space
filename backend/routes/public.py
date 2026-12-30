from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from schemas.common import error_responses
from schemas.faculty import PublicCabinResponse
from services.status_service import build_public_cabin_status

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/cabin/{prof_id}", response_model=PublicCabinResponse, responses=error_responses(404))
def get_public_cabin_qr(
    prof_id: int,
    db: Session = Depends(get_db),
) -> PublicCabinResponse:
    """Unauthenticated zero-install cabin door QR status endpoint."""
    return build_public_cabin_status(db, prof_id)
