"""Transactional live queue state machine, row locks, and abuse guardrails.

Every mutating workflow locks the owning professor row (and relevant queue entries in
ascending ID order) using PostgreSQL `SELECT ... FOR UPDATE` so concurrent faculty edits
and student cancellations never corrupt queue numbering or double-call turns.
"""

from datetime import datetime, timedelta, timezone
import json

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core.errors import SyncSpaceError
from models.queue import QueueActionLog, QueueEntry
from models.schedule import StatusOverride
from models.system import Notification
from models.user import User
from schemas.queue import (
    AcceptQueueResponse,
    ClassCollisionWarning,
    EndMeetingResponse,
    JoinQueueRequest,
    JoinQueueResponse,
    ProfessorQueueResponse,
    QueueActionResponse,
    QueueEntryResponse,
    ReorderQueueRequest,
    StudentQueuesResponse,
    WalkInRequest,
)
from services.health_service import format_utc_timestamp
from services.housekeeping_service import (
    apply_missed_turn_penalty,
    ensure_student_not_banned,
    ensure_utc,
    expire_stale_overrides,
    get_campus_tz,
    get_department_settings,
    run_lazy_housekeeping,
    run_lazy_housekeeping_in_tx,
)
from services.status_service import (
    PURPOSE_WAIT_MINS,
    _compute_status_for_professor,
    _find_next_class,
    _get_today_blocks,
)

ACTIVE_CAP_STATUSES = ("WAITING", "CALLED", "ON_THE_WAY", "IN_MEETING")
DUPLICATE_GUARD_STATUSES = ("WAITING", "CALLED", "ON_THE_WAY", "IN_MEETING", "PAUSED")
IN_PROGRESS_SLOT_STATUSES = ("CALLED", "ON_THE_WAY", "IN_MEETING")
UNAVAILABLE_JOIN_STATUSES = ("ON_LEAVE", "OFFLINE", "IN_CLASS", "BUSY")
UNAVAILABLE_OVERRIDE_STATUSES = ("BUSY", "AWAY", "ON_LEAVE")
HEARTBEAT_STALE_SECONDS = 45
COLLISION_WARNING_MINUTES = 5
DEFAULT_REORDER_NOTE = "Priority updated by faculty"

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "WAITING": {"CALLED", "PAUSED", "IN_MEETING", "CANCELLED"},
    "PAUSED": {"WAITING", "CANCELLED"},
    "CALLED": {"ON_THE_WAY", "NO_SHOW", "UNREACHABLE", "CANCELLED"},
    "ON_THE_WAY": {"IN_MEETING", "NO_SHOW", "CANCELLED"},
    "IN_MEETING": {"COMPLETED"},
    "COMPLETED": set(),
    "NO_SHOW": set(),
    "CANCELLED": set(),
    "UNREACHABLE": set(),
}


def _resolve_utc_now(now_utc: datetime | None) -> datetime:
    return ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)


def _format_optional_utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    return format_utc_timestamp(ensure_utc(value))


def _parse_teammates(raw_json: str | None) -> list[str]:
    if not raw_json:
        return []
    try:
        parsed = json.loads(raw_json)
    except (TypeError, ValueError):
        return []
    if isinstance(parsed, list):
        return [str(item) for item in parsed]
    return []


def _lock_professor(db: Session, prof_id: int) -> User:
    stmt = select(User).where(
        User.id == prof_id,
        User.role == "PROFESSOR",
        User.approval_status == "APPROVED",
    )
    # Why: Row-level lock serializes queue joins, calls, and reorders for this cabin.
    professor = db.execute(stmt.with_for_update()).scalar_one_or_none()
    if professor is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message="Faculty member not found.",
        )
    return professor


def _lock_student(db: Session, student_id: int) -> User:
    # Why: Row-level lock keeps active queue cap checks, cooldown updates, and missed-turn
    # counters consistent when a student taps multiple endpoints simultaneously.
    student = db.execute(
        select(User).where(User.id == student_id).with_for_update()
    ).scalar_one()
    return student


def _lock_entry(db: Session, entry_id: int) -> QueueEntry:
    # Why: Prevents two actions (e.g., professor call vs student leave) from mutating the
    # same ticket simultaneously and producing an invalid state transition.
    entry = db.execute(
        select(QueueEntry).where(QueueEntry.id == entry_id).with_for_update()
    ).scalar_one_or_none()
    if entry is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message="Queue entry not found.",
        )
    return entry


def _get_entry_or_404(db: Session, entry_id: int) -> QueueEntry:
    entry = db.get(QueueEntry, entry_id)
    if entry is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message="Queue entry not found.",
        )
    return entry


def _assert_student_owns(entry: QueueEntry, student: User) -> None:
    if entry.student_id != student.id:
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="You can only manage your own queue entries.",
        )


def _assert_professor_owns(entry: QueueEntry, professor: User) -> None:
    if entry.prof_id != professor.id:
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="You can only manage entries in your own queue.",
        )


def _assert_transition(entry: QueueEntry, target_status: str) -> None:
    allowed = ALLOWED_TRANSITIONS.get(entry.status, set())
    if target_status not in allowed:
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message=f"Cannot move queue entry from {entry.status} to {target_status}.",
            details={"current_status": entry.status, "target_status": target_status},
        )


def _load_waiting_locked(db: Session, prof_id: int) -> list[QueueEntry]:
    stmt = (
        select(QueueEntry)
        .where(QueueEntry.prof_id == prof_id, QueueEntry.status == "WAITING")
        .order_by(QueueEntry.id.asc())
    )
    # Why: Lock waiting rows in ascending ID order to prevent deadlocks during reorder/leave.
    return list(db.execute(stmt.with_for_update()).scalars().all())


def _repack_waiting_positions(db: Session, prof_id: int) -> list[QueueEntry]:
    """Renumber all remaining WAITING rows contiguously from 1..N."""
    rows = _load_waiting_locked(db, prof_id)
    ordered = sorted(rows, key=lambda row: (row.position, row.id))
    for index, row in enumerate(ordered, start=1):
        row.position = index
    db.flush()
    return ordered


def _is_student_reachable(entry: QueueEntry, student: User | None, now_utc: datetime) -> bool:
    if entry.is_walkin or entry.status != "CALLED" or student is None:
        return True
    if student.last_heartbeat_at is None:
        return False
    elapsed = now_utc - ensure_utc(student.last_heartbeat_at)
    return elapsed <= timedelta(seconds=HEARTBEAT_STALE_SECONDS)


def _estimate_wait_for_entry(
    entry: QueueEntry,
    waiting_rows: list[QueueEntry],
    has_active_meeting: bool,
) -> int:
    if entry.status != "WAITING":
        return 0
    ahead_mins = sum(
        PURPOSE_WAIT_MINS.get(row.purpose, 7)
        for row in waiting_rows
        if (row.position, row.id) < (entry.position, entry.id)
    )
    return ahead_mins + (5 if has_active_meeting else 0)


def _load_prof_queue_snapshot(db: Session, prof_id: int) -> tuple[list[QueueEntry], bool]:
    waiting_rows = list(
        db.execute(
            select(QueueEntry)
            .where(QueueEntry.prof_id == prof_id, QueueEntry.status == "WAITING")
            .order_by(QueueEntry.position.asc(), QueueEntry.id.asc())
        ).scalars().all()
    )
    has_meeting = (
        db.execute(
            select(QueueEntry.id)
            .where(QueueEntry.prof_id == prof_id, QueueEntry.status == "IN_MEETING")
            .limit(1)
        ).scalar_one_or_none()
        is not None
    )
    return waiting_rows, has_meeting


def _resolve_entry_display(
    entry: QueueEntry,
    student: User | None,
) -> tuple[str, str | None]:
    if entry.is_walkin:
        return entry.walkin_name or "Walk-In Guest", entry.walkin_roll
    if student is not None:
        return student.full_name, student.roll_or_faculty_id
    return "Student", None


def _entry_timestamps(entry: QueueEntry) -> dict[str, str | None]:
    return {
        "created_at": format_utc_timestamp(ensure_utc(entry.created_at)),
        "called_at": _format_optional_utc(entry.called_at),
        "accept_expires_at": _format_optional_utc(entry.accept_expires_at),
        "accepted_at": _format_optional_utc(entry.accepted_at),
        "arrival_expires_at": _format_optional_utc(entry.arrival_expires_at),
        "meeting_started_at": _format_optional_utc(entry.meeting_started_at),
        "completed_at": _format_optional_utc(entry.completed_at),
    }


def _entry_identity_fields(
    entry: QueueEntry,
    professor: User | None,
    student: User | None,
    live_status: str | None,
) -> dict[str, object]:
    display_name, display_roll = _resolve_entry_display(entry, student)
    return {
        "id": entry.id,
        "prof_id": entry.prof_id,
        "professor_name": professor.full_name if professor else "Faculty",
        "professor_cabin": professor.cabin_number if professor else None,
        "professor_status": live_status or "OFFLINE",
        "student_id": entry.student_id,
        "student_name": display_name,
        "student_roll": display_roll,
        "is_walkin": entry.is_walkin,
    }


def _serialize_entry(
    db: Session,
    entry: QueueEntry,
    now_utc: datetime,
    professor_status: str | None = None,
) -> QueueEntryResponse:
    """Build the exact 26-key API_SPEC.md QueueEntryResponse object."""
    professor = db.get(User, entry.prof_id)
    student = db.get(User, entry.student_id) if entry.student_id is not None else None
    waiting_rows, has_meeting = _load_prof_queue_snapshot(db, entry.prof_id)
    live_status = professor_status
    if live_status is None and professor is not None:
        live_status = _compute_status_for_professor(db, professor, now_utc).live_status
    return QueueEntryResponse(
        **_entry_identity_fields(entry, professor, student, live_status),
        purpose=entry.purpose,  # type: ignore[arg-type]
        purpose_note=entry.purpose_note,
        group_size=entry.group_size,
        teammates=_parse_teammates(entry.teammates_json),
        status=entry.status,  # type: ignore[arg-type]
        position=entry.position,
        total_waiting=len(waiting_rows),
        estimated_wait_mins=_estimate_wait_for_entry(entry, waiting_rows, has_meeting),
        priority_note=entry.priority_note,
        is_student_reachable=_is_student_reachable(entry, student, now_utc),
        **_entry_timestamps(entry),
    )


def _check_student_ban(student: User, now_utc: datetime) -> None:
    # Why: Enforces Admin temporary restrictions before allowing any queue join or resume.
    ensure_student_not_banned(student, now_utc)


def _check_student_cooldown(student: User, now_utc: datetime) -> None:
    # Why: Enforces the 15-minute cooldown triggered after 2 consecutive missed turns.
    if student.cooldown_until is not None and ensure_utc(student.cooldown_until) > now_utc:
        raise SyncSpaceError(
            status_code=429,
            code="COOLDOWN_ACTIVE",
            message="Queue join paused due to recent missed turns. Please wait for cooldown to end.",
            details={"cooldown_until": format_utc_timestamp(ensure_utc(student.cooldown_until))},
        )


def _find_existing_active_entry(db: Session, prof_id: int, student_id: int) -> QueueEntry | None:
    return db.execute(
        select(QueueEntry).where(
            QueueEntry.prof_id == prof_id,
            QueueEntry.student_id == student_id,
            QueueEntry.status.in_(DUPLICATE_GUARD_STATUSES),
        )
    ).scalar_one_or_none()


def _check_join_availability(db: Session, professor: User, now_utc: datetime) -> str:
    if professor.queue_mode in ("CLOSING_SOON", "CLOSED"):
        raise SyncSpaceError(
            status_code=409,
            code="QUEUE_CLOSED",
            message="This faculty queue is currently closed to new joins. Try booking a weekly slot.",
            details={"queue_mode": professor.queue_mode},
        )
    card = _compute_status_for_professor(db, professor, now_utc)
    if card.live_status in UNAVAILABLE_JOIN_STATUSES:
        raise SyncSpaceError(
            status_code=409,
            code="FACULTY_UNAVAILABLE",
            message=f"{professor.full_name} is currently {card.live_status.replace('_', ' ').title()}.",
            details={"live_status": card.live_status},
        )
    return card.live_status


def _check_spam_rate_limit(
    db: Session,
    student_id: int,
    prof_id: int,
    now_utc: datetime,
    window_mins: int,
    max_actions: int,
) -> None:
    # Why: Blocks rapid join/cancel notification spam targeting the same professor.
    cutoff = now_utc - timedelta(minutes=window_mins)
    rows = db.execute(
        select(QueueActionLog.created_at).where(
            QueueActionLog.student_id == student_id,
            QueueActionLog.prof_id == prof_id,
        )
    ).scalars().all()
    recent_count = sum(1 for ts in rows if ensure_utc(ts) >= cutoff)
    if recent_count >= max_actions:
        raise SyncSpaceError(
            status_code=429,
            code="RATE_LIMITED",
            message="Too many join/leave actions for this professor. Please wait a few minutes.",
            details={"window_mins": window_mins, "max_actions": max_actions},
        )


def _check_active_queue_cap(db: Session, student_id: int, max_active: int) -> None:
    # Why: Max-2 active queues cap stops students from hoarding multiple faculty lines at once.
    active_count = int(
        db.execute(
            select(func.count(QueueEntry.id)).where(
                QueueEntry.student_id == student_id,
                QueueEntry.status.in_(ACTIVE_CAP_STATUSES),
            )
        ).scalar_one()
    )
    if active_count >= max_active:
        raise SyncSpaceError(
            status_code=409,
            code="QUEUE_CAP_EXCEEDED",
            message=f"You can only hold {max_active} active queue spots at a time.",
            details={"active_count": active_count, "max_active_queues": max_active},
        )


def _build_join_response(
    db: Session,
    entry: QueueEntry,
    was_duplicate: bool,
    now_utc: datetime,
    prof_status: str | None = None,
) -> JoinQueueResponse:
    return JoinQueueResponse(
        entry=_serialize_entry(db, entry, now_utc, professor_status=prof_status),
        was_duplicate_ignored=was_duplicate,
        server_time_utc=format_utc_timestamp(now_utc),
    )


def _validate_and_prepare_join(
    db: Session,
    professor: User,
    student: User,
    reference_utc: datetime,
) -> tuple[str, int]:
    _check_student_cooldown(student, reference_utc)
    prof_status = _check_join_availability(db, professor, reference_utc)
    dept_settings = get_department_settings(db, student.department)
    _check_spam_rate_limit(
        db,
        student.id,
        professor.id,
        reference_utc,
        dept_settings.spam_window_mins,
        dept_settings.spam_max_actions,
    )
    _check_active_queue_cap(db, student.id, dept_settings.max_active_queues_per_student)
    waiting_rows = _load_waiting_locked(db, professor.id)
    return prof_status, len(waiting_rows) + 1


def _stage_join_entry(
    db: Session,
    prof_id: int,
    student_id: int,
    payload: JoinQueueRequest,
    position: int,
    reference_utc: datetime,
) -> QueueEntry:
    entry = QueueEntry(
        prof_id=prof_id,
        student_id=student_id,
        is_walkin=False,
        purpose=payload.purpose,
        purpose_note=payload.purpose_note,
        group_size=payload.group_size,
        teammates_json=json.dumps(payload.teammates),
        status="WAITING",
        position=position,
        created_at=reference_utc,
    )
    db.add(entry)
    db.add(QueueActionLog(student_id=student_id, prof_id=prof_id, action="JOIN", created_at=reference_utc))
    return entry


def _commit_new_join_entry(
    db: Session,
    professor: User,
    student: User,
    payload: JoinQueueRequest,
    position: int,
    reference_utc: datetime,
) -> QueueEntry | None:
    entry = _stage_join_entry(db, professor.id, student.id, payload, position, reference_utc)
    try:
        db.commit()
    # Why: Recovers idempotently if a concurrent double-tap hits uq_active_student_prof_queue.
    except IntegrityError:
        db.rollback()
        return None
    db.refresh(entry)
    return entry


def join_queue(
    db: Session,
    student: User,
    payload: JoinQueueRequest,
    now_utc: datetime | None = None,
) -> JoinQueueResponse:
    """Join a professor's live queue with idempotency, cap, cooldown, and spam guards."""
    reference_utc = _resolve_utc_now(now_utc)
    professor = _lock_professor(db, payload.prof_id)
    locked_student = _lock_student(db, student.id)
    # Why: Lazy sweep inside the write transaction keeps active counts and cooldowns accurate.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc)

    _check_student_ban(locked_student, reference_utc)
    # Why: Idempotent double-tap guard returns the existing spot before cap/rate-limit checks
    # so slow Wi-Fi retries never create duplicate entries or spurious errors.
    existing = _find_existing_active_entry(db, professor.id, locked_student.id)
    if existing is not None:
        db.commit()
        return _build_join_response(db, existing, True, reference_utc)

    prof_status, next_pos = _validate_and_prepare_join(db, professor, locked_student, reference_utc)
    entry = _commit_new_join_entry(db, professor, locked_student, payload, next_pos, reference_utc)
    if entry is None:
        winner = _find_existing_active_entry(db, payload.prof_id, student.id)
        if winner is None:
            raise SyncSpaceError(
                status_code=409,
                code="CONFLICT",
                message="Unable to join queue due to a concurrent update. Please retry.",
            )
        return _build_join_response(db, winner, True, reference_utc)
    return _build_join_response(db, entry, False, reference_utc, prof_status=prof_status)


def _active_cooldown_str(student: User, reference_utc: datetime) -> str | None:
    if student.cooldown_until is not None and ensure_utc(student.cooldown_until) > reference_utc:
        return format_utc_timestamp(ensure_utc(student.cooldown_until))
    return None


def get_student_queues(
    db: Session,
    student: User,
    now_utc: datetime | None = None,
) -> StudentQueuesResponse:
    """Return a student's active queues, paused queues, urgent call-in, and cooldown state."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep expires unanswered call-ins before building urgent_call or active_count.
    run_lazy_housekeeping(db, now_utc=reference_utc)
    fresh_student = db.get(User, student.id) or student
    dept_settings = get_department_settings(db, fresh_student.department)
    rows = db.execute(
        select(QueueEntry)
        .where(
            QueueEntry.student_id == fresh_student.id,
            QueueEntry.status.in_(DUPLICATE_GUARD_STATUSES),
        )
        .order_by(QueueEntry.created_at.asc(), QueueEntry.id.asc())
    ).scalars().all()
    serialized = [_serialize_entry(db, row, reference_utc) for row in rows]
    active_entries = [item for item in serialized if item.status in ACTIVE_CAP_STATUSES]
    return StudentQueuesResponse(
        active_entries=active_entries,
        paused_entries=[item for item in serialized if item.status == "PAUSED"],
        active_count=len(active_entries),
        max_active_queues=dept_settings.max_active_queues_per_student,
        urgent_call=next((item for item in active_entries if item.status == "CALLED"), None),
        active_session=next(
            (item for item in active_entries if item.status in ("ON_THE_WAY", "IN_MEETING")),
            None,
        ),
        cooldown_until=_active_cooldown_str(fresh_student, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _detect_class_collision(
    db: Session,
    professor: User,
    now_utc: datetime,
) -> ClassCollisionWarning | None:
    campus_tz = get_campus_tz()
    local_now = now_utc.astimezone(campus_tz)
    next_class = _find_next_class(_get_today_blocks(db, professor.id, local_now.weekday()), local_now.time())
    if next_class is None:
        return None
    next_start = datetime.combine(local_now.date(), next_class.start_time, tzinfo=campus_tz)
    mins_until = int((next_start - local_now).total_seconds() // 60)
    if 0 <= mins_until <= COLLISION_WARNING_MINUTES:
        return ClassCollisionWarning(
            title=next_class.title,
            start_time=next_class.start_time.strftime("%H:%M:%S"),
            room=next_class.room,
            minutes_until_start=max(mins_until, 0),
        )
    return None


def _apply_collision_closing_mode(
    db: Session,
    professor: User,
    reference_utc: datetime,
) -> tuple[User, ClassCollisionWarning | None]:
    collision = _detect_class_collision(db, professor, reference_utc)
    if collision is not None and professor.queue_mode == "OPEN":
        locked_prof = _lock_professor(db, professor.id)
        if locked_prof.queue_mode == "OPEN":
            locked_prof.queue_mode = "CLOSING_SOON"
        db.commit()
        return locked_prof, collision
    return professor, collision


def _is_zombie_nudge_active(
    active_meeting: QueueEntryResponse | None,
    zombie_nudge_mins: int,
    reference_utc: datetime,
) -> bool:
    if active_meeting is None or active_meeting.meeting_started_at is None:
        return False
    started_dt = datetime.fromisoformat(active_meeting.meeting_started_at.replace("Z", "+00:00"))
    return (reference_utc - started_dt) >= timedelta(minutes=zombie_nudge_mins)


def _load_active_prof_entries(
    db: Session,
    prof_id: int,
    live_status: str,
    reference_utc: datetime,
) -> list[QueueEntryResponse]:
    rows = db.execute(
        select(QueueEntry)
        .where(QueueEntry.prof_id == prof_id, QueueEntry.status.in_(DUPLICATE_GUARD_STATUSES))
        .order_by(QueueEntry.position.asc(), QueueEntry.id.asc())
    ).scalars().all()
    return [_serialize_entry(db, row, reference_utc, live_status) for row in rows]


def get_professor_queue(
    db: Session,
    professor: User,
    now_utc: datetime | None = None,
) -> ProfessorQueueResponse:
    """Return a professor's live queue monitor payload with collision & zombie signals."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep clears expired call-ins, missed arrivals, and zombie meetings on read.
    run_lazy_housekeeping(db, now_utc=reference_utc, prof_id=professor.id)
    fresh_prof = db.get(User, professor.id) or professor
    fresh_prof, collision = _apply_collision_closing_mode(db, fresh_prof, reference_utc)

    prof_card = _compute_status_for_professor(db, fresh_prof, reference_utc)
    serialized = _load_active_prof_entries(db, fresh_prof.id, prof_card.live_status, reference_utc)
    active_meeting = next((item for item in serialized if item.status == "IN_MEETING"), None)
    called_or_walking = next((item for item in serialized if item.status in ("CALLED", "ON_THE_WAY")), None)
    return ProfessorQueueResponse(
        professor=prof_card,
        active_meeting=active_meeting,
        called_or_on_the_way=called_or_walking,
        waiting_entries=[item for item in serialized if item.status == "WAITING"],
        paused_entries=[item for item in serialized if item.status == "PAUSED"],
        zombie_nudge_active=_is_zombie_nudge_active(active_meeting, fresh_prof.zombie_nudge_mins, reference_utc),
        class_collision_warning=collision,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _ensure_no_active_call_or_meeting(db: Session, prof_id: int) -> None:
    busy_entry = db.execute(
        select(QueueEntry.id)
        .where(
            QueueEntry.prof_id == prof_id,
            QueueEntry.status.in_(IN_PROGRESS_SLOT_STATUSES),
        )
        .limit(1)
    ).scalar_one_or_none()
    if busy_entry is not None:
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message="Finish or skip the current called/active student before calling another.",
        )


def _call_waiting_entry_locked(
    db: Session,
    professor: User,
    entry: QueueEntry,
    now_utc: datetime,
) -> QueueEntry:
    """Transition a locked WAITING entry to CALLED with server UTC accept deadline."""
    _ensure_no_active_call_or_meeting(db, professor.id)
    _assert_transition(entry, "CALLED")
    expires_at = now_utc + timedelta(seconds=professor.accept_window_sec)
    entry.status = "CALLED"
    entry.called_at = now_utc
    entry.accept_expires_at = expires_at
    _repack_waiting_positions(db, professor.id)

    if entry.student_id is not None:
        payload = {
            "entry_id": entry.id,
            "prof_id": professor.id,
            "accept_expires_at": format_utc_timestamp(expires_at),
        }
        db.add(
            Notification(
                user_id=entry.student_id,
                notif_type="CALL_IN",
                title=f"It's your turn — {professor.full_name}",
                body=f"Tap Accept to head to Cabin {professor.cabin_number or 'TBD'}.",
                payload_json=json.dumps(payload),
            )
        )
    db.flush()
    return entry


def call_entry(
    db: Session,
    professor: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Call a specific WAITING student inside a row-locked transaction."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_prof = _lock_professor(db, professor.id)
    # Why: Lazy sweep expires timed-out calls/arrivals before checking whether the cabin is free.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    entry = _lock_entry(db, entry_id)
    _assert_professor_owns(entry, locked_prof)

    _call_waiting_entry_locked(db, locked_prof, entry, reference_utc)
    db.commit()
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _check_professor_went_busy_for_accept(
    db: Session,
    professor: User,
    entry: QueueEntry,
    now_utc: datetime,
) -> None:
    """Raise 410 PROFESSOR_WENT_BUSY if faculty switched unavailable mid-countdown."""
    active_overrides = db.execute(
        select(StatusOverride)
        .where(
            StatusOverride.prof_id == professor.id,
            StatusOverride.is_active.is_(True),
            StatusOverride.status.in_(UNAVAILABLE_OVERRIDE_STATUSES),
        )
        .order_by(StatusOverride.created_at.desc(), StatusOverride.id.desc())
    ).scalars().all()
    live_override = next((row for row in active_overrides if ensure_utc(row.expires_at) > now_utc), None)
    if live_override is not None and entry.status in ("CALLED", "CANCELLED"):
        if entry.status == "CALLED":
            entry.status = "CANCELLED"
            entry.accept_expires_at = None
            db.commit()
        raise SyncSpaceError(
            status_code=410,
            code="PROFESSOR_WENT_BUSY",
            message=live_override.reason or f"{professor.full_name} is currently unavailable.",
            details={"override_status": live_override.status, "reason": live_override.reason},
        )


def _auto_pause_other_student_queues(
    db: Session,
    student_id: int,
    accepted_entry_id: int,
) -> int:
    """Pause every other WAITING or CALLED ticket held by this student."""
    stmt = (
        select(QueueEntry)
        .where(
            QueueEntry.student_id == student_id,
            QueueEntry.id != accepted_entry_id,
            QueueEntry.status.in_(("WAITING", "CALLED")),
        )
        .order_by(QueueEntry.id.asc())
    )
    # Why: Lock rows in ascending ID order to avoid deadlocks when two professors call at once.
    others = db.execute(stmt.with_for_update()).scalars().all()

    affected_prof_ids: set[int] = set()
    for other in others:
        other.status = "PAUSED"
        # Why: Clearing call timers stops lazy sweep from penalizing an auto-paused call.
        other.called_at = None
        other.accept_expires_at = None
        affected_prof_ids.add(other.prof_id)

    for prof_id in sorted(affected_prof_ids):
        _repack_waiting_positions(db, prof_id)
    return len(others)


def _fail_if_turn_expired(
    db: Session,
    locked_prof: User,
    locked_student: User,
    entry: QueueEntry,
    reference_utc: datetime,
) -> None:
    # Why: Check server UTC expiry before lazy sweep so late accept taps always return 410 TURN_EXPIRED.
    if entry.accept_expires_at is None or ensure_utc(entry.accept_expires_at) >= reference_utc:
        return
    if entry.status == "CALLED":
        entry.status = "NO_SHOW"
        apply_missed_turn_penalty(db, locked_student, reference_utc)
        _repack_waiting_positions(db, locked_prof.id)
        db.commit()
    if entry.status == "NO_SHOW":
        raise SyncSpaceError(
            status_code=410,
            code="TURN_EXPIRED",
            message="Your 2-minute turn window expired on the server clock.",
        )


def accept_call(
    db: Session,
    student: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> AcceptQueueResponse:
    """Accept a CALLED turn within the 2-minute server UTC window and auto-pause other queues."""
    reference_utc = _resolve_utc_now(now_utc)
    preview = _get_entry_or_404(db, entry_id)
    _assert_student_owns(preview, student)

    locked_prof = _lock_professor(db, preview.prof_id)
    locked_student = _lock_student(db, student.id)
    entry = _lock_entry(db, entry_id)
    # Why: Expire stale overrides first so an already-elapsed BUSY override does not block accept.
    expire_stale_overrides(db, reference_utc, prof_id=locked_prof.id)
    _check_professor_went_busy_for_accept(db, locked_prof, entry, reference_utc)
    _fail_if_turn_expired(db, locked_prof, locked_student, entry, reference_utc)

    _assert_transition(entry, "ON_THE_WAY")
    entry.status = "ON_THE_WAY"
    entry.accepted_at = reference_utc
    entry.arrival_expires_at = reference_utc + timedelta(seconds=locked_prof.arrival_window_sec)
    locked_student.consecutive_misses = 0
    locked_student.cooldown_until = None
    auto_paused_count = _auto_pause_other_student_queues(db, locked_student.id, entry.id)
    db.commit()
    return AcceptQueueResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        auto_paused_count=auto_paused_count,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _validate_student_cancel_status(entry: QueueEntry, log_leave: bool) -> None:
    if log_leave:
        _assert_transition(entry, "CANCELLED")
    elif entry.status != "CALLED":
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message=f"Only CALLED turns can be declined (current status: {entry.status}).",
        )


def _cancel_student_entry(
    db: Session,
    student: User,
    entry_id: int,
    log_leave: bool,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    reference_utc = _resolve_utc_now(now_utc)
    preview = _get_entry_or_404(db, entry_id)
    _assert_student_owns(preview, student)

    locked_prof = _lock_professor(db, preview.prof_id)
    # Why: Lazy sweep ensures expired call-ins are finalized before checking leave/decline transitions.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    entry = _lock_entry(db, entry_id)
    _validate_student_cancel_status(entry, log_leave)

    entry.status = "CANCELLED"
    entry.accept_expires_at = None
    entry.arrival_expires_at = None
    if log_leave:
        db.add(QueueActionLog(student_id=student.id, prof_id=locked_prof.id, action="LEAVE", created_at=reference_utc))
    _repack_waiting_positions(db, locked_prof.id)
    db.commit()
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def leave_queue(
    db: Session,
    student: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Cancel a student's queue entry, log LEAVE for anti-spam, and repack positions."""
    return _cancel_student_entry(db, student, entry_id, log_leave=True, now_utc=now_utc)


def decline_call(
    db: Session,
    student: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Decline a CALLED turn and free the professor immediately."""
    return _cancel_student_entry(db, student, entry_id, log_leave=False, now_utc=now_utc)


def pause_entry(
    db: Session,
    student: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Pause a WAITING entry and repack remaining spots."""
    reference_utc = _resolve_utc_now(now_utc)
    preview = _get_entry_or_404(db, entry_id)
    _assert_student_owns(preview, student)

    locked_prof = _lock_professor(db, preview.prof_id)
    # Why: Lazy sweep keeps queue state consistent before repacking waiting spots.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    entry = _lock_entry(db, entry_id)
    _assert_transition(entry, "PAUSED")
    entry.status = "PAUSED"
    _repack_waiting_positions(db, locked_prof.id)
    db.commit()
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def resume_entry(
    db: Session,
    student: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Resume a PAUSED entry if the student is under the Max-2 active queue cap."""
    reference_utc = _resolve_utc_now(now_utc)
    preview = _get_entry_or_404(db, entry_id)
    _assert_student_owns(preview, student)

    locked_prof = _lock_professor(db, preview.prof_id)
    locked_student = _lock_student(db, student.id)
    # Why: Lazy sweep frees expired active spots before checking the Max-2 active queue cap.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc)
    entry = _lock_entry(db, entry_id)
    _assert_transition(entry, "WAITING")

    _check_student_ban(locked_student, reference_utc)
    dept_settings = get_department_settings(db, locked_student.department)
    _check_active_queue_cap(db, locked_student.id, dept_settings.max_active_queues_per_student)

    waiting_rows = _load_waiting_locked(db, locked_prof.id)
    entry.status = "WAITING"
    entry.called_at = None
    entry.accept_expires_at = None
    entry.position = len(waiting_rows) + 1
    db.commit()
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _ensure_no_active_meeting(db: Session, prof_id: int) -> None:
    existing_meeting = db.execute(
        select(QueueEntry.id)
        .where(QueueEntry.prof_id == prof_id, QueueEntry.status == "IN_MEETING")
        .limit(1)
    ).scalar_one_or_none()
    if existing_meeting is not None:
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message="End the current active meeting before starting another.",
        )


def start_meeting(
    db: Session,
    professor: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Move an ON_THE_WAY student (or WAITING walk-in) into IN_MEETING."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_prof = _lock_professor(db, professor.id)
    # Why: Lazy sweep auto-closes stale zombie meetings and expired arrivals first.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    entry = _lock_entry(db, entry_id)
    _assert_professor_owns(entry, locked_prof)

    if entry.status == "WAITING" and not entry.is_walkin:
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message="Call the student first before starting the meeting.",
        )
    _assert_transition(entry, "IN_MEETING")
    _ensure_no_active_meeting(db, locked_prof.id)

    entry.status = "IN_MEETING"
    entry.meeting_started_at = reference_utc
    _repack_waiting_positions(db, locked_prof.id)
    db.commit()
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def end_meeting(
    db: Session,
    professor: User,
    entry_id: int,
    call_next: bool = False,
    now_utc: datetime | None = None,
) -> EndMeetingResponse:
    """Complete an active meeting and optionally call the next WAITING student atomically."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_prof = _lock_professor(db, professor.id)
    # Why: Lazy sweep reconciles any expired timers inside the locked transaction before completing.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    entry = _lock_entry(db, entry_id)
    _assert_professor_owns(entry, locked_prof)
    _assert_transition(entry, "COMPLETED")

    entry.status = "COMPLETED"
    entry.completed_at = reference_utc
    db.flush()

    next_entry: QueueEntry | None = None
    if call_next:
        waiting_rows = _load_waiting_locked(db, locked_prof.id)
        ordered = sorted(waiting_rows, key=lambda row: (row.position, row.id))
        if ordered:
            next_entry = _call_waiting_entry_locked(db, locked_prof, ordered[0], reference_utc)

    db.commit()
    return EndMeetingResponse(
        completed_entry=_serialize_entry(db, entry, reference_utc),
        next_called_entry=_serialize_entry(db, next_entry, reference_utc) if next_entry else None,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def mark_no_show(
    db: Session,
    professor: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Mark a CALLED or ON_THE_WAY student NO_SHOW and enforce 2-miss cooldown."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_prof = _lock_professor(db, professor.id)
    entry = _lock_entry(db, entry_id)
    _assert_professor_owns(entry, locked_prof)
    if entry.status not in ("CALLED", "ON_THE_WAY"):
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message=f"Only CALLED or ON_THE_WAY entries can be marked NO_SHOW (current: {entry.status}).",
        )

    locked_student = _lock_student(db, entry.student_id) if entry.student_id is not None else None
    # Why: Run lazy sweep after validating the active call/arrival so an expired timer swept
    # during this request does not reject the professor's tap or double-count misses.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    if entry.status in ("CALLED", "ON_THE_WAY"):
        entry.status = "NO_SHOW"
        if locked_student is not None:
            apply_missed_turn_penalty(db, locked_student, reference_utc)
    _repack_waiting_positions(db, locked_prof.id)
    db.commit()
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def mark_unreachable(
    db: Session,
    professor: User,
    entry_id: int,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Skip a CALLED student whose phone stopped sending heartbeats."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_prof = _lock_professor(db, professor.id)
    # Why: Lazy sweep handles already-expired call-ins before skipping an unreachable device.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    entry = _lock_entry(db, entry_id)
    _assert_professor_owns(entry, locked_prof)
    if entry.status != "CALLED":
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message=f"Only CALLED entries can be marked UNREACHABLE (current: {entry.status}).",
        )

    entry.status = "UNREACHABLE"
    entry.accept_expires_at = None
    _repack_waiting_positions(db, locked_prof.id)
    db.commit()
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _apply_reorder_positions(
    db: Session,
    ordered_rows: list[QueueEntry],
    old_positions: dict[int, int],
    note: str,
    professor: User,
) -> None:
    for new_pos, row in enumerate(ordered_rows, start=1):
        old_pos = old_positions[row.id]
        row.position = new_pos
        if new_pos != old_pos:
            row.priority_note = note
        if new_pos > old_pos and row.student_id is not None:
            db.add(
                Notification(
                    user_id=row.student_id,
                    notif_type="QUEUE_REORDERED",
                    title="Queue order updated",
                    body=f"{professor.full_name}: {note} (new position #{new_pos}).",
                    payload_json=json.dumps({"entry_id": row.id, "new_position": new_pos}),
                )
            )


def reorder_queue(
    db: Session,
    professor: User,
    payload: ReorderQueueRequest,
    now_utc: datetime | None = None,
) -> ProfessorQueueResponse:
    """Safely reorder WAITING entries, skipping rows cancelled concurrently."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_prof = _lock_professor(db, professor.id)
    # Why: Lazy sweep clears expired states before locking remaining waiting rows for reorder.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    waiting_rows = _load_waiting_locked(db, locked_prof.id)

    waiting_by_id = {row.id: row for row in waiting_rows}
    old_positions = {row.id: row.position for row in waiting_rows}
    seen_ids: set[int] = set()
    ordered_rows: list[QueueEntry] = []
    # Why: Intersect submitted IDs with locked WAITING rows so a student cancelling mid-drag
    # is skipped cleanly without crashing or leaving gaps in queue numbering.
    for entry_id in payload.ordered_entry_ids:
        if entry_id in waiting_by_id and entry_id not in seen_ids:
            ordered_rows.append(waiting_by_id[entry_id])
            seen_ids.add(entry_id)

    leftovers = sorted(
        (row for row in waiting_rows if row.id not in seen_ids),
        key=lambda row: (row.position, row.id),
    )
    ordered_rows.extend(leftovers)
    note = payload.priority_note or DEFAULT_REORDER_NOTE
    _apply_reorder_positions(db, ordered_rows, old_positions, note, locked_prof)
    db.commit()
    return get_professor_queue(db, locked_prof, now_utc=reference_utc)


def _insert_walkin_next(
    db: Session,
    professor: User,
    entry: QueueEntry,
    waiting_rows: list[QueueEntry],
) -> None:
    ordered = sorted(waiting_rows, key=lambda row: (row.position, row.id))
    for index, row in enumerate(ordered, start=2):
        row.position = index
        row.priority_note = "Walk-in added ahead by faculty"
        if row.student_id is not None:
            db.add(
                Notification(
                    user_id=row.student_id,
                    notif_type="QUEUE_REORDERED",
                    title="Walk-in added ahead",
                    body=f"{professor.full_name} added a walk-in guest ahead (new position #{index}).",
                    payload_json=json.dumps({"entry_id": row.id, "new_position": index}),
                )
            )
    entry.position = 1
    db.add(entry)


def _build_walkin_entry(
    prof_id: int,
    payload: WalkInRequest,
    position: int,
    reference_utc: datetime,
) -> QueueEntry:
    return QueueEntry(
        prof_id=prof_id,
        student_id=None,
        is_walkin=True,
        walkin_name=payload.walkin_name,
        walkin_roll=payload.walkin_roll,
        purpose=payload.purpose,
        purpose_note=payload.purpose_note,
        group_size=payload.group_size,
        teammates_json="[]",
        status="WAITING",
        position=position,
        priority_note="Walk-in added by faculty",
        created_at=reference_utc,
    )


def add_walkin(
    db: Session,
    professor: User,
    payload: WalkInRequest,
    now_utc: datetime | None = None,
) -> QueueActionResponse:
    """Add a guest without a SyncSpace account at END, NEXT, or START_NOW."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_prof = _lock_professor(db, professor.id)
    # Why: Lazy sweep auto-closes any zombie session before evaluating START_NOW availability.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    waiting_rows = _load_waiting_locked(db, locked_prof.id)
    entry = _build_walkin_entry(locked_prof.id, payload, len(waiting_rows) + 1, reference_utc)

    if payload.placement == "START_NOW":
        _ensure_no_active_call_or_meeting(db, locked_prof.id)
        entry.status = "IN_MEETING"
        entry.position = 0
        entry.meeting_started_at = reference_utc
        entry.priority_note = "Walk-in started immediately"
        db.add(entry)
    elif payload.placement == "NEXT":
        _insert_walkin_next(db, locked_prof, entry, waiting_rows)
    else:
        db.add(entry)

    db.commit()
    db.refresh(entry)
    return QueueActionResponse(
        entry=_serialize_entry(db, entry, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )
