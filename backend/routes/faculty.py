from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from core.security import get_current_user, require_professor, require_student
from database import get_db
from models.user import User
from schemas.common import error_responses
from schemas.faculty import (
    CancelTimetableBlockRequest,
    CancelTimetableBlockResponse,
    CreateTimetableBlockRequest,
    CreateTimetableBlockResponse,
    FacultyDetailResponse,
    FacultyListResponse,
    FacultyScheduleResponse,
    FacultySortOption,
    FlagCabinEmptyResponse,
    ManualOverrideRequest,
    ManualOverrideResponse,
    PresenceCheckInRequest,
    PresenceCheckInResponse,
    QueueModeRequest,
    QueueModeResponse,
)
from services.status_service import (
    apply_manual_override,
    cancel_timetable_block,
    clear_manual_override,
    create_timetable_block,
    flag_cabin_empty,
    get_faculty_detail,
    get_faculty_schedule,
    list_faculty_directory,
    record_presence_checkin,
    update_queue_mode,
)

router = APIRouter(prefix="/api/faculty", tags=["faculty"])


@router.get("", response_model=FacultyListResponse, responses=error_responses(401, 422))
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


@router.post(
    "/me/override",
    response_model=ManualOverrideResponse,
    responses=error_responses(401, 403, 409, 422),
)
def create_manual_override(
    payload: ManualOverrideRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> ManualOverrideResponse:
    """Apply a server-timed manual status override for the authenticated professor."""
    return apply_manual_override(db, current_professor, payload)


@router.delete(
    "/me/override",
    response_model=FacultyDetailResponse,
    responses=error_responses(401, 403, 409),
)
def delete_manual_override(
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> FacultyDetailResponse:
    """Clear the professor's active manual override and restore auto timetable."""
    return clear_manual_override(db, current_professor)


@router.patch(
    "/me/queue-mode",
    response_model=QueueModeResponse,
    responses=error_responses(401, 403, 422),
)
def patch_queue_mode(
    payload: QueueModeRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> QueueModeResponse:
    """Toggle the authenticated professor's queue between OPEN, CLOSING_SOON, and CLOSED."""
    return update_queue_mode(db, current_professor, payload)


@router.post(
    "/me/presence-checkin",
    response_model=PresenceCheckInResponse,
    responses=error_responses(401, 403, 409, 422),
)
def post_presence_checkin(
    payload: PresenceCheckInRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> PresenceCheckInResponse:
    """Resolve open Cabin Empty reports by confirming presence or setting 30m Away."""
    return record_presence_checkin(db, current_professor, payload)


@router.post(
    "/me/timetable",
    response_model=CreateTimetableBlockResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(401, 403, 409, 422),
)
def post_timetable_block(
    payload: CreateTimetableBlockRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> CreateTimetableBlockResponse:
    """Add a recurring timetable block and optionally generate weekly booking slots."""
    return create_timetable_block(db, current_professor, payload)


@router.patch(
    "/me/timetable/{block_id}/cancel",
    response_model=CancelTimetableBlockResponse,
    responses=error_responses(401, 403, 404, 409, 422),
)
def patch_cancel_timetable_block(
    block_id: int,
    payload: CancelTimetableBlockRequest | None = None,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> CancelTimetableBlockResponse:
    """Cancel a timetable block, cancel upcoming matching slots, and notify students."""
    request_body = payload if payload is not None else CancelTimetableBlockRequest()
    return cancel_timetable_block(db, current_professor, block_id, request_body)


@router.get(
    "/{prof_id}",
    response_model=FacultyDetailResponse,
    responses=error_responses(401, 404),
)
def get_faculty_by_id(
    prof_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultyDetailResponse:
    """Return a single approved professor's live card and server UTC timestamp."""
    return get_faculty_detail(db, prof_id, current_user=current_user)


@router.get(
    "/{prof_id}/schedule",
    response_model=FacultyScheduleResponse,
    responses=error_responses(401, 404),
)
def get_professor_schedule(
    prof_id: int,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultyScheduleResponse:
    """Return a professor's weekly timetable blocks with live state and booked slot counts."""
    return get_faculty_schedule(db, prof_id)


@router.post(
    "/{prof_id}/flag-empty",
    response_model=FlagCabinEmptyResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(401, 403, 404),
)
def post_flag_cabin_empty(
    prof_id: int,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> FlagCabinEmptyResponse:
    """Report a professor's cabin empty and trigger the P1 presence check-in alert."""
    return flag_cabin_empty(db, current_student, prof_id)
