from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from core.security import require_professor, require_student
from database import get_db
from models.user import User
from schemas.common import error_responses
from schemas.queue import (
    AcceptQueueResponse,
    EndMeetingRequest,
    EndMeetingResponse,
    JoinQueueRequest,
    JoinQueueResponse,
    ProfessorQueueResponse,
    QueueActionResponse,
    ReorderQueueRequest,
    StudentQueuesResponse,
    WalkInRequest,
)
from services.queue_service import (
    accept_call,
    add_walkin,
    call_entry,
    decline_call,
    end_meeting,
    get_professor_queue,
    get_student_queues,
    join_queue,
    leave_queue,
    mark_no_show,
    mark_unreachable,
    pause_entry,
    reorder_queue,
    resume_entry,
    start_meeting,
)

router = APIRouter(prefix="/api/queues", tags=["queues"])


@router.post(
    "/join",
    response_model=JoinQueueResponse,
    status_code=201,
    responses={
        200: {"model": JoinQueueResponse, "description": "Idempotent duplicate join ignored"},
        **error_responses(401, 403, 404, 409, 422, 429),
    },
)
def post_join_queue(
    payload: JoinQueueRequest,
    response: Response,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> JoinQueueResponse:
    """Join a professor's live queue (returns 200 on idempotent double-tap)."""
    result = join_queue(db, current_student, payload)
    if result.was_duplicate_ignored:
        response.status_code = 200
    return result


@router.get("/mine", response_model=StudentQueuesResponse, responses=error_responses(401, 403))
def get_my_queues(
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> StudentQueuesResponse:
    """Return active/paused queue tickets, urgent call-ins, and cooldown status."""
    return get_student_queues(db, current_student)


@router.get(
    "/professor/me",
    response_model=ProfessorQueueResponse,
    responses=error_responses(401, 403),
)
def get_my_professor_queue(
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> ProfessorQueueResponse:
    """Return the authenticated professor's queue monitor with collision & zombie alerts."""
    return get_professor_queue(db, current_professor)


@router.patch(
    "/professor/me/reorder",
    response_model=ProfessorQueueResponse,
    responses=error_responses(401, 403, 422),
)
def patch_reorder_queue(
    payload: ReorderQueueRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> ProfessorQueueResponse:
    """Reorder WAITING entries safely with transparent priority notes."""
    return reorder_queue(db, current_professor, payload)


@router.post(
    "/professor/me/walk-in",
    response_model=QueueActionResponse,
    status_code=201,
    responses=error_responses(401, 403, 409, 422),
)
def post_walkin_guest(
    payload: WalkInRequest,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Insert a walk-in guest without an app account at END, NEXT, or START_NOW."""
    return add_walkin(db, current_professor, payload)


@router.post(
    "/{entry_id}/leave",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_leave_queue(
    entry_id: int,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Cancel a student's queue entry and log LEAVE for rate limiting."""
    return leave_queue(db, current_student, entry_id)


@router.post(
    "/{entry_id}/pause",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_pause_entry(
    entry_id: int,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Pause a WAITING queue entry."""
    return pause_entry(db, current_student, entry_id)


@router.post(
    "/{entry_id}/resume",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_resume_entry(
    entry_id: int,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Resume a PAUSED entry if within the Max-2 active queue cap."""
    return resume_entry(db, current_student, entry_id)


@router.post(
    "/{entry_id}/call",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_call_entry(
    entry_id: int,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Call a WAITING student and start the 2-minute accept countdown."""
    return call_entry(db, current_professor, entry_id)


@router.post(
    "/{entry_id}/accept",
    response_model=AcceptQueueResponse,
    responses=error_responses(401, 403, 404, 409, 410),
)
def post_accept_call(
    entry_id: int,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> AcceptQueueResponse:
    """Accept a CALLED turn and auto-pause all other active queues for this student."""
    return accept_call(db, current_student, entry_id)


@router.post(
    "/{entry_id}/decline",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_decline_call(
    entry_id: int,
    current_student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Decline a CALLED turn and free the professor immediately."""
    return decline_call(db, current_student, entry_id)


@router.post(
    "/{entry_id}/start-meeting",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_start_meeting(
    entry_id: int,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Start meeting with an ON_THE_WAY student or WAITING walk-in guest."""
    return start_meeting(db, current_professor, entry_id)


@router.post(
    "/{entry_id}/end-meeting",
    response_model=EndMeetingResponse,
    responses=error_responses(401, 403, 404, 409, 422),
)
def post_end_meeting(
    entry_id: int,
    payload: EndMeetingRequest | None = None,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> EndMeetingResponse:
    """Complete an active meeting and optionally call the next WAITING student."""
    call_next = payload.call_next if payload is not None else False
    return end_meeting(db, current_professor, entry_id, call_next=call_next)


@router.post(
    "/{entry_id}/no-show",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_mark_no_show(
    entry_id: int,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Mark a CALLED or ON_THE_WAY entry NO_SHOW and apply 2-miss cooldown."""
    return mark_no_show(db, current_professor, entry_id)


@router.post(
    "/{entry_id}/mark-unreachable",
    response_model=QueueActionResponse,
    responses=error_responses(401, 403, 404, 409),
)
def post_mark_unreachable(
    entry_id: int,
    current_professor: User = Depends(require_professor),
    db: Session = Depends(get_db),
) -> QueueActionResponse:
    """Skip a CALLED student whose device stopped sending heartbeats."""
    return mark_unreachable(db, current_professor, entry_id)
