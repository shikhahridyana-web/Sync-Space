from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from core.security import get_current_user, require_professor
from database import get_db
from models.user import User
from schemas.faculty import (
    FacultyListResponse,
    FacultyScheduleResponse,
    FacultySortOption,
    ManualOverrideRequest,
    ManualOverrideResponse,
    QueueModeRequest,
    QueueModeResponse,
)
from services.status_service import (
    apply_manual_override,
    get_faculty_schedule,
    list_faculty_directory,
    update_queue_mode,
)

router = APIRouter(prefix="/api/faculty", tags=["faculty"])


@router.get("", response_model=FacultyListResponse)
def get_faculty_directory(
    search: str | None = Query(default=None),
    department: str | None = Query(default=None),
    status: str | None = Query(default=None),
    queue_open: bool | None = Query(default=None),
    sort: FacultySortOption = Query(default="wait"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultyListResponse:
    """List approved faculty with live status, queue wait metrics, and server UTC time."""
    return list_faculty_directory(
        db,
        current_user=current_user,
        search=search,
        department=department,
        status_filter=status,
        queue_open=queue_open,
        sort_by=sort,
    )


@router.post("/me/override", response_model=ManualOverrideResponse)
def create_manual_override(
    payload: ManualOverrideRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> ManualOverrideResponse:
    """Apply a server-timed manual status override for the authenticated professor."""
    return apply_manual_override(db, current_professor, payload)


@router.patch("/me/queue-mode", response_model=QueueModeResponse)
def patch_queue_mode(
    payload: QueueModeRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> QueueModeResponse:
    """Toggle the authenticated professor's queue between OPEN, CLOSING_SOON, and CLOSED."""
    return update_queue_mode(db, current_professor, payload)


@router.get("/{prof_id}/schedule", response_model=FacultyScheduleResponse)
def get_professor_schedule(
    prof_id: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultyScheduleResponse:
    """Return a professor's weekly timetable blocks with live state and booked slot counts."""
    return get_faculty_schedule(db, prof_id)
