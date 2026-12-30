from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from core.security import get_current_user, require_student
from database import get_db
from models.user import User
from schemas.common import error_responses
from schemas.slot import (
    BookSlotRequest,
    CancelSlotRequest,
    FacultySlotsListResponse,
    SlotActionResponse,
    StudentBookingsListResponse,
)
from services.slot_service import (
    book_weekly_slot,
    cancel_weekly_slot,
    list_faculty_slots,
    list_student_bookings,
)

router = APIRouter(prefix="/api/slots", tags=["slots"])


@router.get(
    "/faculty/{prof_id}",
    response_model=FacultySlotsListResponse,
    responses=error_responses(401, 404, 422),
)
def get_faculty_slots(
    prof_id: int,
    from_date: date | None = Query(default=None),
    days: int = Query(default=7, ge=1, le=31),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultySlotsListResponse:
    """List weekly office-hour slots for a professor with conflict flags."""
    return list_faculty_slots(
        db,
        current_user=current_user,
        prof_id=prof_id,
        from_date=from_date,
        days=days,
    )


@router.get(
    "/mine",
    response_model=StudentBookingsListResponse,
    responses=error_responses(401, 403),
)
def get_my_slot_bookings(
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> StudentBookingsListResponse:
    """Return the authenticated student's booked and cancelled weekly slots."""
    return list_student_bookings(db, current_student)


@router.post(
    "/{slot_id}/book",
    response_model=SlotActionResponse,
    responses=error_responses(401, 403, 404, 409, 422),
)
def post_book_slot(
    slot_id: int,
    payload: BookSlotRequest,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> SlotActionResponse:
    """Atomically reserve an open weekly slot with row lock and self-overlap guard."""
    return book_weekly_slot(db, current_student, slot_id, payload)


@router.post(
    "/{slot_id}/cancel",
    response_model=SlotActionResponse,
    responses=error_responses(401, 403, 404, 409, 422),
)
def post_cancel_slot(
    slot_id: int,
    payload: CancelSlotRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SlotActionResponse:
    """Cancel a weekly slot as the booking student or owning professor."""
    request_body = payload if payload is not None else CancelSlotRequest()
    return cancel_weekly_slot(db, current_user, slot_id, request_body)
