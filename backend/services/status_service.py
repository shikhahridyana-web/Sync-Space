"""Timetable-driven faculty status engine, directory builder, and timed overrides.

All timestamps are computed strictly from server UTC (`now_utc`) and converted to
the configured campus timezone only when comparing against local timetable times.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone, tzinfo
import json

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from core.errors import SyncSpaceError
from models.queue import CabinFlag, QueueEntry
from models.schedule import StatusOverride, Timetable, WeeklySlot
from models.system import Notification
from models.user import User
from schemas.faculty import (
    CancelTimetableBlockRequest,
    CancelTimetableBlockResponse,
    CreateTimetableBlockRequest,
    CreateTimetableBlockResponse,
    FacultyCardResponse,
    FacultyDetailResponse,
    FacultyListResponse,
    FacultyScheduleResponse,
    FlagCabinEmptyResponse,
    ManualOverrideRequest,
    ManualOverrideResponse,
    NextClassResponse,
    PresenceCheckInRequest,
    PresenceCheckInResponse,
    PublicCabinResponse,
    QueueModeRequest,
    QueueModeResponse,
    TimetableBlockResponse,
)
from services.health_service import format_utc_timestamp
from services.housekeeping_service import (
    ensure_student_not_banned,
    ensure_utc,
    get_campus_tz,
    run_lazy_housekeeping,
    run_lazy_housekeeping_in_tx,
)

ACTIVE_STUDENT_STATUSES = ("WAITING", "CALLED", "ON_THE_WAY", "IN_MEETING", "PAUSED")
CLASS_BLOCK_TYPES = ("LECTURE", "LAB")
UNAVAILABLE_OVERRIDE_STATUSES = ("BUSY", "AWAY", "ON_LEAVE")

DEPARTMENT_ALIASES: dict[str, str] = {
    "cse": "computer science & engineering",
    "ece": "electronics & communication engineering",
    "ee": "electrical engineering",
    "me": "mechanical engineering",
}

PURPOSE_WAIT_MINS: dict[str, int] = {
    "SIGNATURE": 3,
    "DOUBT": 6,
    "OTHER": 7,
    "GRADE_QUERY": 8,
    "PROJECT_REVIEW": 12,
}

STATUS_SORT_RANK: dict[str, int] = {
    "FREE": 0,
    "IN_MEETING": 1,
    "CLOSING_SOON": 2,
    "IN_CLASS": 3,
    "BUSY": 4,
    "ON_LEAVE": 5,
    "OFFLINE": 6,
}


@dataclass(frozen=True)
class ComputedStatus:
    """Internal result of evaluating faculty status priority rules."""

    live_status: str
    status_source: str
    status_subtitle: str
    override_expires_at: str | None = None
    override_reason: str | None = None
    active_override: StatusOverride | None = None
    active_block: Timetable | None = None


def _format_time_12h(value: time) -> str:
    return value.strftime("%I:%M %p").lstrip("0")


def _format_dt_12h(value: datetime, campus_tz: tzinfo) -> str:
    return _format_time_12h(ensure_utc(value).astimezone(campus_tz).time())


def _format_time_hms(value: time) -> str:
    return value.strftime("%H:%M:%S")


def _resolve_utc_now(now_utc: datetime | None) -> datetime:
    return ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)


def _get_approved_professor(db: Session, prof_id: int) -> User:
    professor = db.execute(
        select(User).where(
            User.id == prof_id,
            User.role == "PROFESSOR",
            User.approval_status == "APPROVED",
        )
    ).scalar_one_or_none()
    if professor is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message="Faculty member not found.",
        )
    return professor


def _get_active_overrides(db: Session, prof_id: int, now_utc: datetime) -> list[StatusOverride]:
    stmt = (
        select(StatusOverride)
        .where(
            StatusOverride.prof_id == prof_id,
            StatusOverride.is_active.is_(True),
            StatusOverride.expires_at > now_utc,
        )
        .order_by(StatusOverride.created_at.desc(), StatusOverride.id.desc())
    )
    rows = db.execute(stmt).scalars().all()
    # Why: Double-check normalized UTC expiry in Python because SQLite returns naive timestamps.
    return [row for row in rows if ensure_utc(row.expires_at) > now_utc]


def _has_active_meeting(db: Session, prof_id: int) -> bool:
    meeting_id = db.execute(
        select(QueueEntry.id)
        .where(QueueEntry.prof_id == prof_id, QueueEntry.status == "IN_MEETING")
        .limit(1)
    ).scalar_one_or_none()
    return meeting_id is not None


def _get_today_blocks(db: Session, prof_id: int, day_of_week: int) -> list[Timetable]:
    stmt = (
        select(Timetable)
        .where(
            Timetable.prof_id == prof_id,
            Timetable.day_of_week == day_of_week,
            Timetable.is_cancelled.is_(False),
        )
        .order_by(Timetable.start_time.asc(), Timetable.id.asc())
    )
    return list(db.execute(stmt).scalars().all())


def _is_outside_campus_hours(professor: User, local_time: time) -> bool:
    # Why: Faculty privacy rule hides live cabin presence outside configured campus hours.
    if not professor.campus_only_visibility:
        return False
    return local_time < professor.campus_hours_start or local_time >= professor.campus_hours_end


def _compute_queue_metrics(db: Session, prof_id: int) -> tuple[int, int, int]:
    """Return `(waiting_count, walkin_count, estimated_wait_mins)` for waiting entries."""
    rows = db.execute(
        select(QueueEntry.purpose, QueueEntry.is_walkin).where(
            QueueEntry.prof_id == prof_id,
            QueueEntry.status == "WAITING",
        )
    ).all()
    waiting_count = len(rows)
    walkin_count = sum(1 for _, is_walkin in rows if is_walkin)
    estimated_wait_mins = sum(PURPOSE_WAIT_MINS.get(purpose, 7) for purpose, _ in rows)
    return waiting_count, walkin_count, estimated_wait_mins


def _find_next_class(today_blocks: list[Timetable], local_time: time) -> Timetable | None:
    for block in today_blocks:
        if block.block_type in CLASS_BLOCK_TYPES and block.start_time > local_time:
            return block
    return None


def _find_active_block(today_blocks: list[Timetable], local_time: time) -> Timetable | None:
    for block in today_blocks:
        if block.start_time <= local_time < block.end_time:
            if block.block_type in CLASS_BLOCK_TYPES:
                return block
    for block in today_blocks:
        if block.start_time <= local_time < block.end_time and block.block_type == "OFFICE_HOURS":
            return block
    return None


def _status_from_override(
    override: StatusOverride,
    campus_tz: tzinfo,
    status_source: str,
) -> ComputedStatus:
    end_label = _format_dt_12h(override.expires_at, campus_tz)
    expires_utc = format_utc_timestamp(ensure_utc(override.expires_at))

    # Why: SCHEMA.sql allows AWAY overrides, while API_SPEC.md uses a 7-state live_status
    # enum without AWAY; map AWAY to BUSY with a clear subtitle so clients stay in sync.
    if override.status == "ON_LEAVE":
        live_status = "ON_LEAVE"
        subtitle = override.reason or f"On leave until {end_label}"
    elif override.status == "AWAY":
        live_status = "BUSY"
        subtitle = f"Away until {end_label}"
    elif override.status == "BUSY":
        live_status = "BUSY"
        subtitle = override.reason or f"Busy until {end_label}"
    else:
        live_status = "FREE"
        subtitle = f"Available until {end_label}"

    return ComputedStatus(
        live_status=live_status,
        status_source=status_source,
        status_subtitle=subtitle,
        override_expires_at=expires_utc,
        override_reason=override.reason,
        active_override=override,
    )


def _evaluate_open_or_closed_status(
    professor: User,
    active_block: Timetable | None,
) -> ComputedStatus:
    """Resolve Priority 7 & 8 fallback when inside campus hours and not in class."""
    # Priority 7 — Why: Scheduled OFFICE_HOURS or an OPEN queue makes faculty available during campus hours.
    if active_block is not None and active_block.block_type == "OFFICE_HOURS":
        return ComputedStatus(
            live_status="FREE",
            status_source="AUTO_TIMETABLE",
            status_subtitle=f"Office Hours until {_format_time_12h(active_block.end_time)}",
            active_block=active_block,
        )
    if professor.queue_mode == "OPEN":
        return ComputedStatus("FREE", "QUEUE_MODE", "Available in cabin")
    # Priority 8 — Why: Explicit CLOSED queue outside scheduled office hours shows OFFLINE.
    return ComputedStatus("OFFLINE", "QUEUE_MODE", "Queue closed")


def _after_hours_status(professor: User) -> ComputedStatus:
    hours_range = (
        f"{_format_time_12h(professor.campus_hours_start)} – "
        f"{_format_time_12h(professor.campus_hours_end)}"
    )
    return ComputedStatus(
        live_status="OFFLINE",
        status_source="AFTER_HOURS",
        status_subtitle=f"Outside campus hours ({hours_range})",
    )


def _evaluate_schedule_status(
    professor: User,
    local_time: time,
    waiting_count: int,
    today_blocks: list[Timetable],
) -> ComputedStatus:
    """Resolve privacy cutoff, active timetable block, and queue-mode fallback."""
    # Priority 4 — Why: Privacy cutoff hides faculty presence outside configured campus hours.
    if _is_outside_campus_hours(professor, local_time):
        return _after_hours_status(professor)

    # Priority 5 — Why: Non-cancelled lectures/labs beat CLOSING_SOON because faculty are teaching.
    active_block = _find_active_block(today_blocks, local_time)
    if active_block is not None and active_block.block_type in CLASS_BLOCK_TYPES:
        return ComputedStatus(
            live_status="IN_CLASS",
            status_source="AUTO_TIMETABLE",
            status_subtitle=f"{active_block.title} until {_format_time_12h(active_block.end_time)}",
            active_block=active_block,
        )

    # Priority 6 — Why: CLOSING_SOON drains the line and blocks new joins without showing green FREE.
    if professor.queue_mode == "CLOSING_SOON":
        return ComputedStatus(
            live_status="CLOSING_SOON",
            status_source="QUEUE_MODE",
            status_subtitle=f"Closing soon • {waiting_count} left in line",
            active_block=active_block,
        )

    return _evaluate_open_or_closed_status(professor, active_block)


def _pick_leave_override(active_overrides: list[StatusOverride]) -> StatusOverride | None:
    admin_leave = next(
        (row for row in active_overrides if row.set_by_role == "ADMIN" and row.status == "ON_LEAVE"),
        None,
    )
    return admin_leave or next((row for row in active_overrides if row.status == "ON_LEAVE"), None)


def _evaluate_priority_status(
    db: Session,
    professor: User,
    now_utc: datetime,
    campus_tz: tzinfo,
    waiting_count: int,
    today_blocks: list[Timetable],
) -> ComputedStatus:
    """Apply the locked status priority hierarchy top-to-bottom."""
    active_overrides = _get_active_overrides(db, professor.id, now_utc)
    leave_override = _pick_leave_override(active_overrides)
    # Priority 1 — Why: Active ON_LEAVE overrides supersede live meetings and timetable blocks.
    if leave_override is not None:
        source = "ADMIN_OVERRIDE" if leave_override.set_by_role == "ADMIN" else "MANUAL_OVERRIDE"
        return _status_from_override(leave_override, campus_tz, source)

    # Priority 2 — Why: An ongoing student meeting reflects real cabin occupancy over schedule.
    if _has_active_meeting(db, professor.id):
        return ComputedStatus("IN_MEETING", "LIVE_MEETING", f"In Meeting • {waiting_count} waiting")

    # Priority 3 — Why: Non-expired manual overrides take precedence until server UTC expiry passes.
    if active_overrides:
        latest = active_overrides[0]
        source = "ADMIN_OVERRIDE" if latest.set_by_role == "ADMIN" else "MANUAL_OVERRIDE"
        return _status_from_override(latest, campus_tz, source)

    local_time = now_utc.astimezone(campus_tz).time()
    return _evaluate_schedule_status(professor, local_time, waiting_count, today_blocks)


def _compute_next_free_estimate(
    status: ComputedStatus,
    professor: User,
    now_utc: datetime,
    campus_tz: tzinfo,
    estimated_wait_mins: int,
) -> str:
    """Derive a plain-English availability ETA strictly from server UTC."""
    if status.live_status == "FREE":
        return "Available Now"
    if status.live_status == "CLOSING_SOON":
        return "Draining current line"
    if status.live_status == "IN_MEETING":
        eta_utc = now_utc + timedelta(minutes=max(estimated_wait_mins, 5))
        return f"~{_format_dt_12h(eta_utc, campus_tz)}"
    if status.live_status == "IN_CLASS" and status.active_block is not None:
        return f"After {_format_time_12h(status.active_block.end_time)}"
    if status.active_override is not None:
        label = _format_dt_12h(status.active_override.expires_at, campus_tz)
        return f"Until {label}" if status.live_status == "ON_LEAVE" else f"After {label}"
    if status.status_source == "QUEUE_MODE":
        return "Queue Closed"
    return f"Opens at {_format_time_12h(professor.campus_hours_start)}"


def _count_open_slots(db: Session, prof_id: int, local_now: datetime) -> int:
    today = local_now.date()
    rows = db.execute(
        select(WeeklySlot.slot_date, WeeklySlot.end_time).where(
            WeeklySlot.prof_id == prof_id,
            WeeklySlot.status == "OPEN",
            WeeklySlot.slot_date >= today,
        )
    ).all()
    # Why: Exclude today's already-ended slots so counts match what students can actually book.
    return sum(
        1 for slot_date, end_t in rows if slot_date > today or end_t > local_now.time()
    )


def _count_unresolved_flags(db: Session, prof_id: int) -> int:
    count = db.execute(
        select(func.count(CabinFlag.id)).where(
            CabinFlag.prof_id == prof_id,
            CabinFlag.resolved_at.is_(None),
        )
    ).scalar_one()
    return int(count)


def _student_active_entry_map(db: Session, current_user: User | None) -> dict[int, int]:
    if current_user is None or current_user.role != "STUDENT":
        return {}
    rows = db.execute(
        select(QueueEntry.prof_id, QueueEntry.id).where(
            QueueEntry.student_id == current_user.id,
            QueueEntry.status.in_(ACTIVE_STUDENT_STATUSES),
        )
    ).all()
    return {prof_id: entry_id for prof_id, entry_id in rows}


def _build_next_class(today_blocks: list[Timetable], local_time: time) -> NextClassResponse | None:
    next_block = _find_next_class(today_blocks, local_time)
    if next_block is None:
        return None
    return NextClassResponse(
        title=next_block.title,
        start_time=_format_time_hms(next_block.start_time),
        room=next_block.room,
    )


def _faculty_identity_fields(professor: User) -> dict[str, object]:
    return {
        "id": professor.id,
        "full_name": professor.full_name,
        "designation": professor.designation,
        "department": professor.department,
        "cabin_number": professor.cabin_number,
        "avatar_initials": professor.avatar_initials,
    }


def _compute_status_for_professor(
    db: Session,
    professor: User,
    now_utc: datetime,
    student_entries: dict[int, int] | None = None,
) -> FacultyCardResponse:
    campus_tz = get_campus_tz()
    local_now = now_utc.astimezone(campus_tz)
    today_blocks = _get_today_blocks(db, professor.id, local_now.weekday())
    waiting, walkin, wait_mins = _compute_queue_metrics(db, professor.id)
    computed = _evaluate_priority_status(db, professor, now_utc, campus_tz, waiting, today_blocks)
    joined_entry_id = (student_entries or {}).get(professor.id)
    return FacultyCardResponse(
        **_faculty_identity_fields(professor),
        live_status=computed.live_status,  # type: ignore[arg-type]
        status_source=computed.status_source,
        status_subtitle=computed.status_subtitle,
        override_expires_at=computed.override_expires_at,
        override_reason=computed.override_reason,
        queue_mode=professor.queue_mode,
        waiting_count=waiting,
        walkin_count=walkin,
        estimated_wait_mins=wait_mins,
        next_free_estimate=_compute_next_free_estimate(computed, professor, now_utc, campus_tz, wait_mins),
        next_class=_build_next_class(today_blocks, local_now.time()),
        open_slots_count=_count_open_slots(db, professor.id, local_now),
        current_student_joined=joined_entry_id is not None,
        current_student_entry_id=joined_entry_id,
        unresolved_empty_flags=_count_unresolved_flags(db, professor.id),
    )


def compute_faculty_status(
    db: Session,
    prof_id: int,
    now_utc: datetime | None = None,
    current_user: User | None = None,
) -> FacultyCardResponse:
    """Compute live faculty availability, wait estimate, and next transition from UTC time."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Expire stale overrides before computing status so auto-fallback is deterministic.
    run_lazy_housekeeping(db, now_utc=reference_utc, prof_id=prof_id)
    professor = _get_approved_professor(db, prof_id)
    student_entries = _student_active_entry_map(db, current_user)
    return _compute_status_for_professor(db, professor, reference_utc, student_entries)


def get_faculty_detail(
    db: Session,
    prof_id: int,
    current_user: User | None = None,
    now_utc: datetime | None = None,
) -> FacultyDetailResponse:
    """Return a single approved professor card plus server UTC timestamp."""
    reference_utc = _resolve_utc_now(now_utc)
    card = compute_faculty_status(db, prof_id, now_utc=reference_utc, current_user=current_user)
    return FacultyDetailResponse(
        professor=card,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _matches_filters(
    card: FacultyCardResponse,
    search: str | None,
    department: str | None,
    status_filter: str | None,
    queue_open: bool | None,
) -> bool:
    if search:
        needle = search.strip().lower()
        haystack = " ".join(
            part for part in (card.full_name, card.department, card.designation or "", card.cabin_number or "")
        ).lower()
        if needle and needle not in haystack:
            return False

    if department:
        dept_key = department.strip().lower()
        dept_target = DEPARTMENT_ALIASES.get(dept_key, dept_key)
        if dept_target and dept_target not in card.department.lower():
            return False

    if status_filter:
        cleaned_status = status_filter.strip().upper()
        if cleaned_status and card.live_status != cleaned_status:
            return False

    if queue_open is True and card.queue_mode != "OPEN":
        return False
    if queue_open is False and card.queue_mode == "OPEN":
        return False
    return True


def _sort_faculty_cards(cards: list[FacultyCardResponse], sort_by: str) -> list[FacultyCardResponse]:
    mode = (sort_by or "wait").strip().lower()
    if mode == "name":
        return sorted(cards, key=lambda c: c.full_name.lower())
    if mode == "status":
        return sorted(
            cards,
            key=lambda c: (STATUS_SORT_RANK.get(c.live_status, 99), c.estimated_wait_mins, c.full_name.lower()),
        )
    return sorted(cards, key=lambda c: (c.estimated_wait_mins, c.full_name.lower()))


def list_faculty_directory(
    db: Session,
    current_user: User | None = None,
    search: str | None = None,
    department: str | None = None,
    status_filter: str | None = None,
    queue_open: bool | None = None,
    sort_by: str = "wait",
    now_utc: datetime | None = None,
) -> FacultyListResponse:
    """Return filtered, sorted directory cards for approved professors only."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep expires stale overrides and timers before rendering live directory cards.
    run_lazy_housekeeping(db, now_utc=reference_utc)

    # Why: Hide PENDING and REJECTED faculty accounts so unverified sign-ups never appear to students.
    professors = db.execute(
        select(User)
        .where(User.role == "PROFESSOR", User.approval_status == "APPROVED")
        .order_by(User.full_name.asc())
    ).scalars().all()
    student_entries = _student_active_entry_map(db, current_user)
    cards = [
        _compute_status_for_professor(db, prof, reference_utc, student_entries)
        for prof in professors
    ]
    filtered = [
        card
        for card in cards
        if _matches_filters(card, search, department, status_filter, queue_open)
    ]
    return FacultyListResponse(
        faculty=_sort_faculty_cards(filtered, sort_by),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _compute_end_of_day_utc(professor: User, local_now: datetime, campus_tz: tzinfo, now_utc: datetime) -> datetime:
    end_local = datetime.combine(local_now.date(), professor.campus_hours_end, tzinfo=campus_tz)
    # Why: If a professor sets END_OF_DAY after campus hours, extend to 23:59:59 local time
    # so expires_at stays strictly in the future UTC instead of expiring immediately.
    if end_local.astimezone(timezone.utc) <= now_utc:
        end_local = datetime.combine(local_now.date(), time(23, 59, 59), tzinfo=campus_tz)
    candidate_utc = end_local.astimezone(timezone.utc)
    if candidate_utc <= now_utc:
        return now_utc + timedelta(minutes=1)
    return candidate_utc


def _resolve_custom_expiry(custom_expires_at: datetime | None, now_utc: datetime) -> datetime:
    # Why: Reject missing or non-future CUSTOM timestamps to enforce mandatory server-UTC expiry.
    if custom_expires_at is None:
        raise SyncSpaceError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="custom_expires_at is required when expiry_rule is CUSTOM.",
        )
    custom_utc = ensure_utc(custom_expires_at)
    if custom_utc <= now_utc:
        raise SyncSpaceError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="custom_expires_at must be in the future.",
        )
    return custom_utc


def _resolve_override_expiry(
    db: Session,
    professor: User,
    expiry_rule: str,
    custom_expires_at: datetime | None,
    now_utc: datetime,
) -> datetime:
    """Compute exact server UTC expiry so manual overrides can never stay stuck forever."""
    # Why: Relative durations are anchored strictly to server UTC so client clock skew cannot extend overrides.
    if expiry_rule == "15_MINS":
        return now_utc + timedelta(minutes=15)
    if expiry_rule == "30_MINS":
        return now_utc + timedelta(minutes=30)
    if expiry_rule == "1_HOUR":
        return now_utc + timedelta(hours=1)

    campus_tz = get_campus_tz()
    local_now = now_utc.astimezone(campus_tz)
    if expiry_rule == "UNTIL_NEXT_CLASS":
        today_blocks = _get_today_blocks(db, professor.id, local_now.weekday())
        next_class = _find_next_class(today_blocks, local_now.time())
        if next_class is not None:
            # Why: Timetable start times are campus-local; convert back to UTC for uniform DB expiry checks.
            next_local = datetime.combine(local_now.date(), next_class.start_time, tzinfo=campus_tz)
            return next_local.astimezone(timezone.utc)
        return _compute_end_of_day_utc(professor, local_now, campus_tz, now_utc)

    if expiry_rule == "END_OF_DAY":
        return _compute_end_of_day_utc(professor, local_now, campus_tz, now_utc)

    return _resolve_custom_expiry(custom_expires_at, now_utc)


def _add_call_cancelled_notice(
    db: Session,
    entry: QueueEntry,
    professor_id: int,
    override_status: str,
    reason: str | None,
    notice: str,
) -> None:
    if entry.student_id is None:
        return
    payload = {"entry_id": entry.id, "prof_id": professor_id, "override_status": override_status, "reason": reason}
    db.add(
        Notification(
            user_id=entry.student_id,
            notif_type="CALL_CANCELLED",
            title="Call-in cancelled",
            body=notice,
            payload_json=json.dumps(payload),
        )
    )


def _cancel_called_entries(
    db: Session,
    professor: User,
    override_status: str,
    reason: str | None,
) -> int:
    """Cancel pending CALLED countdowns and notify students when faculty go unavailable."""
    if override_status not in UNAVAILABLE_OVERRIDE_STATUSES:
        return 0
    stmt = select(QueueEntry).where(QueueEntry.prof_id == professor.id, QueueEntry.status == "CALLED")
    # Why: Lock pending CALLED entries so a concurrent accept_call cannot race with cancellation.
    called_entries = db.execute(stmt.with_for_update()).scalars().all()
    if not called_entries:
        return 0

    notice = reason or f"{professor.full_name} switched status to {override_status}."
    for entry in called_entries:
        entry.status = "CANCELLED"
        entry.accept_expires_at = None
        _add_call_cancelled_notice(db, entry, professor.id, override_status, reason, notice)
    return len(called_entries)


def _ensure_no_admin_leave_conflict(active_overrides: list[StatusOverride]) -> None:
    # Why: Prevent faculty from silently bypassing an active Department Admin emergency leave.
    if any(row.set_by_role == "ADMIN" and row.status == "ON_LEAVE" for row in active_overrides):
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message="Department Admin leave override is active and cannot be replaced.",
        )


def _deactivate_professor_overrides(active_overrides: list[StatusOverride]) -> None:
    # Why: Supersede prior active professor overrides so only the latest timer drives status.
    for prior in active_overrides:
        if prior.set_by_role == "PROFESSOR":
            prior.is_active = False


def update_queue_mode(
    db: Session,
    professor: User,
    payload: QueueModeRequest,
    now_utc: datetime | None = None,
) -> QueueModeResponse:
    """Switch a professor's queue mode between OPEN, CLOSING_SOON, and CLOSED."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock the professor row so queue-mode toggles serialize cleanly against student joins.
    locked_professor = db.execute(
        select(User).where(User.id == professor.id).with_for_update()
    ).scalar_one()
    # Why: Lazy sweep inside the write transaction clears expired call-ins before recomputing card.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_professor.id)
    locked_professor.queue_mode = payload.queue_mode
    db.commit()
    return QueueModeResponse(
        professor=_compute_status_for_professor(db, locked_professor, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _record_professor_override(
    db: Session,
    locked_prof: User,
    payload: ManualOverrideRequest,
    expires_at_utc: datetime,
) -> None:
    db.add(
        StatusOverride(
            prof_id=locked_prof.id,
            status=payload.status,
            expiry_rule=payload.expiry_rule,
            reason=payload.reason,
            set_by_user_id=locked_prof.id,
            set_by_role="PROFESSOR",
            is_active=True,
            expires_at=expires_at_utc,
        )
    )


def apply_manual_override(
    db: Session,
    professor: User,
    payload: ManualOverrideRequest,
    now_utc: datetime | None = None,
) -> ManualOverrideResponse:
    """Create a timed manual override, superseding prior professor overrides cleanly."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock the professor row so BUSY/ON_LEAVE transitions serialize with student accept_call.
    locked_prof = db.execute(
        select(User).where(User.id == professor.id).with_for_update()
    ).scalar_one()
    # Why: Lazy sweep clears expired overrides and turns inside the locked transaction.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)

    active_overrides = _get_active_overrides(db, locked_prof.id, reference_utc)
    _ensure_no_admin_leave_conflict(active_overrides)
    expires_at_utc = _resolve_override_expiry(
        db, locked_prof, payload.expiry_rule, payload.custom_expires_at, reference_utc
    )
    _deactivate_professor_overrides(active_overrides)
    _record_professor_override(db, locked_prof, payload, expires_at_utc)
    cancelled_count = _cancel_called_entries(db, locked_prof, payload.status, payload.reason)
    db.commit()
    return ManualOverrideResponse(
        professor=_compute_status_for_professor(db, locked_prof, reference_utc),
        cancelled_call_count=cancelled_count,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def clear_manual_override(
    db: Session,
    professor: User,
    now_utc: datetime | None = None,
) -> FacultyDetailResponse:
    """Deactivate active professor overrides and restore auto-timetable availability."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Row lock prevents concurrent override creation while restoring auto-timetable mode.
    locked_prof = db.execute(
        select(User).where(User.id == professor.id).with_for_update()
    ).scalar_one()
    # Why: Lazy sweep clears expired turns/overrides before evaluating active admin leaves.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    active_overrides = _get_active_overrides(db, locked_prof.id, reference_utc)
    _ensure_no_admin_leave_conflict(active_overrides)
    _deactivate_professor_overrides(active_overrides)
    db.commit()
    return FacultyDetailResponse(
        professor=_compute_status_for_professor(db, locked_prof, reference_utc),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _apply_away_from_checkin(
    db: Session,
    locked_prof: User,
    reference_utc: datetime,
) -> None:
    active_overrides = _get_active_overrides(db, locked_prof.id, reference_utc)
    _ensure_no_admin_leave_conflict(active_overrides)
    _deactivate_professor_overrides(active_overrides)
    away_req = ManualOverrideRequest(
        status="AWAY",
        expiry_rule="30_MINS",
        reason="Marked away from cabin presence check-in",
    )
    _record_professor_override(db, locked_prof, away_req, reference_utc + timedelta(minutes=30))
    _cancel_called_entries(db, locked_prof, "AWAY", away_req.reason)


def record_presence_checkin(
    db: Session,
    professor: User,
    payload: PresenceCheckInRequest,
    now_utc: datetime | None = None,
) -> PresenceCheckInResponse:
    """Resolve open Cabin Empty flags via CONFIRMED_HERE or a 30-min SET_AWAY override."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock the professor row so presence check-in and student flag/accept calls serialize.
    locked_prof = db.execute(
        select(User).where(User.id == professor.id).with_for_update()
    ).scalar_one()
    # Why: Lazy sweep clears expired overrides before checking admin leave conflicts.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=locked_prof.id)
    # Why: Lock open cabin flags so simultaneous check-ins resolve each flag exactly once.
    open_flags = db.execute(
        select(CabinFlag)
        .where(CabinFlag.prof_id == locked_prof.id, CabinFlag.resolved_at.is_(None))
        .with_for_update()
    ).scalars().all()
    if payload.action == "SET_AWAY":
        _apply_away_from_checkin(db, locked_prof, reference_utc)
    for flag in open_flags:
        flag.resolved_at = reference_utc
        flag.resolution = payload.action
    db.commit()
    return PresenceCheckInResponse(
        professor=_compute_status_for_professor(db, locked_prof, reference_utc),
        resolved_flags=len(open_flags),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _upcoming_occurrence_date(local_now: datetime, target_weekday: int, end_time: time) -> date:
    days_ahead = (target_weekday - local_now.weekday()) % 7
    if days_ahead == 0 and end_time <= local_now.time():
        days_ahead = 7
    return local_now.date() + timedelta(days=days_ahead)


def _ensure_no_timetable_overlap(
    db: Session,
    prof_id: int,
    day_of_week: int,
    start_time: time,
    end_time: time,
) -> None:
    # Why: Prevent overlapping non-cancelled blocks for the same professor on the same weekday.
    existing = db.execute(
        select(Timetable).where(
            Timetable.prof_id == prof_id,
            Timetable.day_of_week == day_of_week,
            Timetable.is_cancelled.is_(False),
        )
    ).scalars().all()
    for block in existing:
        if start_time < block.end_time and end_time > block.start_time:
            raise SyncSpaceError(
                status_code=409,
                code="CONFLICT",
                message=f"Overlaps existing timetable block '{block.title}'.",
            )


def _generate_slots_for_block(
    db: Session,
    prof_id: int,
    slot_date: date,
    payload: CreateTimetableBlockRequest,
) -> int:
    cursor = datetime.combine(slot_date, payload.start_time)
    limit = datetime.combine(slot_date, payload.end_time)
    step = timedelta(minutes=payload.slot_duration_mins)
    existing_starts = set(
        db.execute(
            select(WeeklySlot.start_time).where(
                WeeklySlot.prof_id == prof_id,
                WeeklySlot.slot_date == slot_date,
            )
        ).scalars().all()
    )
    created = 0
    while cursor + step <= limit:
        start_t = cursor.time()
        end_t = (cursor + step).time()
        if start_t not in existing_starts:
            db.add(WeeklySlot(prof_id=prof_id, slot_date=slot_date, start_time=start_t, end_time=end_t, status="OPEN"))
            existing_starts.add(start_t)
            created += 1
        cursor += step
    return created


def create_timetable_block(
    db: Session,
    professor: User,
    payload: CreateTimetableBlockRequest,
    now_utc: datetime | None = None,
) -> CreateTimetableBlockResponse:
    """Create a recurring timetable block and optionally generate upcoming weekly slots."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock the professor row so timetable creation and slot generation serialize cleanly.
    locked_prof = db.execute(
        select(User).where(User.id == professor.id).with_for_update()
    ).scalar_one()
    _ensure_no_timetable_overlap(db, locked_prof.id, payload.day_of_week, payload.start_time, payload.end_time)

    block = Timetable(
        prof_id=locked_prof.id,
        day_of_week=payload.day_of_week,
        start_time=payload.start_time,
        end_time=payload.end_time,
        block_type=payload.block_type,
        title=payload.title,
        room=payload.room,
    )
    db.add(block)
    db.flush()
    local_now = reference_utc.astimezone(get_campus_tz())
    slots_created = 0
    if payload.generate_weekly_slots:
        occurrence = _upcoming_occurrence_date(local_now, payload.day_of_week, payload.end_time)
        slots_created = _generate_slots_for_block(db, locked_prof.id, occurrence, payload)
    db.commit()
    db.refresh(block)
    return CreateTimetableBlockResponse(
        block=_serialize_timetable_block(db, block, local_now),
        slots_created=slots_created,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _cancel_matching_slots_for_block(
    db: Session,
    block: Timetable,
    professor: User,
    occurrence: date,
    cancel_reason: str | None,
) -> int:
    # Why: Lock matching OPEN/BOOKED slots so a student cannot book simultaneously during cancellation.
    slots = db.execute(
        select(WeeklySlot)
        .where(
            WeeklySlot.prof_id == professor.id,
            WeeklySlot.slot_date == occurrence,
            WeeklySlot.status.in_(("OPEN", "BOOKED")),
            WeeklySlot.start_time >= block.start_time,
            WeeklySlot.start_time < block.end_time,
        )
        .with_for_update()
    ).scalars().all()
    notified_ids: set[int] = set()
    note = f" Reason: {cancel_reason}" if cancel_reason else ""
    for slot in slots:
        booked_student_id = slot.booked_by_student_id if slot.status == "BOOKED" else None
        slot.status = "CANCELLED_BY_FACULTY"
        slot.cancel_reason = cancel_reason
        if booked_student_id is not None:
            notified_ids.add(booked_student_id)
            db.add(
                Notification(
                    user_id=booked_student_id,
                    notif_type="SLOT_CANCELLED",
                    title=f"{block.title} cancelled",
                    body=f"{professor.full_name} cancelled {block.title} on {occurrence.isoformat()}.{note}",
                    payload_json=json.dumps({"slot_id": slot.id, "block_id": block.id}),
                )
            )
    return len(notified_ids)


def cancel_timetable_block(
    db: Session,
    professor: User,
    block_id: int,
    payload: CancelTimetableBlockRequest,
    now_utc: datetime | None = None,
) -> CancelTimetableBlockResponse:
    """Cancel a recurring timetable block, cancel upcoming matching slots, and notify students."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock the block row so concurrent cancellations or slot generation cannot race.
    block = db.execute(
        select(Timetable).where(Timetable.id == block_id).with_for_update()
    ).scalar_one_or_none()
    if block is None:
        raise SyncSpaceError(status_code=404, code="NOT_FOUND", message="Timetable block not found.")
    if block.prof_id != professor.id:
        raise SyncSpaceError(status_code=403, code="ROLE_FORBIDDEN", message="You can only cancel your own timetable blocks.")
    if block.is_cancelled:
        raise SyncSpaceError(status_code=409, code="CONFLICT", message="Timetable block is already cancelled.")

    block.is_cancelled = True
    block.cancel_reason = payload.cancel_reason
    local_now = reference_utc.astimezone(get_campus_tz())
    occurrence = _upcoming_occurrence_date(local_now, block.day_of_week, block.end_time)
    notified = _cancel_matching_slots_for_block(db, block, professor, occurrence, payload.cancel_reason)
    db.commit()
    db.refresh(block)
    return CancelTimetableBlockResponse(
        block=_serialize_timetable_block(db, block, local_now),
        notified_students=notified,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _notify_cabin_checkin_if_unread(
    db: Session,
    prof_id: int,
    unresolved_count: int,
) -> None:
    if unresolved_count < 1:
        return
    has_unread_checkin = db.execute(
        select(Notification.id).where(
            Notification.user_id == prof_id,
            Notification.notif_type == "CABIN_CHECKIN",
            Notification.is_read.is_(False),
        ).limit(1)
    ).scalar_one_or_none()
    if has_unread_checkin is None:
        db.add(
            Notification(
                user_id=prof_id,
                notif_type="CABIN_CHECKIN",
                title="Cabin presence check requested",
                body="A waiting student flagged your cabin as empty. Confirm you are here or set Away.",
                payload_json=json.dumps({"prof_id": prof_id, "unresolved_empty_flags": unresolved_count}),
            )
        )


def flag_cabin_empty(
    db: Session,
    student: User,
    prof_id: int,
    now_utc: datetime | None = None,
) -> FlagCabinEmptyResponse:
    """Log a student 'Cabin Empty?' report and alert the professor if unresolved flags exist."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock student row so temporary Admin ban checks stay consistent during flagging.
    locked_student = db.execute(select(User).where(User.id == student.id).with_for_update()).scalar_one()
    # Why: Lazy sweep clears stale overrides/timers before logging a fresh presence flag.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=prof_id)
    ensure_student_not_banned(locked_student, reference_utc)
    professor = _get_approved_professor(db, prof_id)

    flag = CabinFlag(prof_id=professor.id, student_id=locked_student.id, created_at=reference_utc)
    db.add(flag)
    db.flush()
    unresolved_count = _count_unresolved_flags(db, professor.id)
    _notify_cabin_checkin_if_unread(db, professor.id, unresolved_count)
    db.commit()
    db.refresh(flag)
    return FlagCabinEmptyResponse(
        flag_id=flag.id,
        prof_id=professor.id,
        unresolved_empty_flags=unresolved_count,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _block_live_state(block: Timetable, today_weekday: int, local_time: time) -> str:
    if block.is_cancelled:
        return "CANCELLED"
    if block.day_of_week != today_weekday:
        return "SCHEDULED"
    if local_time >= block.end_time:
        return "DONE"
    if block.start_time <= local_time < block.end_time:
        return "ACTIVE"
    return "UPCOMING"


def _next_occurrence_date(today: date, target_weekday: int) -> date:
    days_ahead = (target_weekday - today.weekday()) % 7
    return today + timedelta(days=days_ahead)


def _count_booked_slots_for_block(db: Session, block: Timetable, today: date) -> int:
    occurrence = _next_occurrence_date(today, block.day_of_week)
    count = db.execute(
        select(func.count(WeeklySlot.id)).where(
            WeeklySlot.prof_id == block.prof_id,
            WeeklySlot.slot_date == occurrence,
            WeeklySlot.status == "BOOKED",
            WeeklySlot.start_time >= block.start_time,
            WeeklySlot.start_time < block.end_time,
        )
    ).scalar_one()
    return int(count)


def _serialize_timetable_block(db: Session, block: Timetable, local_now: datetime) -> TimetableBlockResponse:
    return TimetableBlockResponse(
        id=block.id,
        day_of_week=block.day_of_week,
        start_time=_format_time_hms(block.start_time),
        end_time=_format_time_hms(block.end_time),
        block_type=block.block_type,
        title=block.title,
        room=block.room,
        is_cancelled=block.is_cancelled,
        cancel_reason=block.cancel_reason,
        live_state=_block_live_state(block, local_now.weekday(), local_now.time()),
        booked_slots_count=_count_booked_slots_for_block(db, block, local_now.date()),
    )


def get_faculty_schedule(
    db: Session,
    prof_id: int,
    now_utc: datetime | None = None,
) -> FacultyScheduleResponse:
    """Return a professor's weekly timetable blocks with live state and booked slot counts."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep ensures expired overrides are cleared before returning schedule metadata.
    run_lazy_housekeeping(db, now_utc=reference_utc, prof_id=prof_id)
    _get_approved_professor(db, prof_id)

    campus_tz = get_campus_tz()
    local_now = reference_utc.astimezone(campus_tz)
    blocks = db.execute(
        select(Timetable)
        .where(Timetable.prof_id == prof_id)
        .order_by(Timetable.day_of_week.asc(), Timetable.start_time.asc(), Timetable.id.asc())
    ).scalars().all()

    return FacultyScheduleResponse(
        prof_id=prof_id,
        today_day_of_week=local_now.weekday(),
        blocks=[_serialize_timetable_block(db, block, local_now) for block in blocks],
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _format_campus_hours_label(professor: User) -> str:
    start_str = professor.campus_hours_start.strftime("%I:%M %p")
    end_str = professor.campus_hours_end.strftime("%I:%M %p")
    return f"{start_str} – {end_str}"


def _build_public_cabin_identity(professor: User) -> dict[str, object]:
    return {
        "prof_id": professor.id,
        "full_name": professor.full_name,
        "designation": professor.designation,
        "department": professor.department,
        "cabin_number": professor.cabin_number,
        "privacy_note": "Live cabin status automatically hides outside campus hours.",
    }


def _build_after_hours_cabin(
    professor: User,
    hours_label: str,
    reference_utc: datetime,
) -> PublicCabinResponse:
    return PublicCabinResponse(
        **_build_public_cabin_identity(professor),
        live_status="OFFLINE",
        status_subtitle=f"Outside campus hours ({hours_label})",
        waiting_count=0,
        estimated_wait_mins=0,
        next_free_estimate=f"Opens at {_format_time_12h(professor.campus_hours_start)}",
        campus_hours_label=hours_label,
        is_after_hours=True,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def build_public_cabin_status(
    db: Session,
    prof_id: int,
    now_utc: datetime | None = None,
) -> PublicCabinResponse:
    """Build the privacy-safe unauthenticated door QR payload for a professor."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep expires stale overrides/call-ins before showing public cabin status.
    run_lazy_housekeeping(db, now_utc=reference_utc, prof_id=prof_id)
    professor = _get_approved_professor(db, prof_id)
    hours_label = _format_campus_hours_label(professor)

    # Why: Outside campus hours, force OFFLINE and zero wait count so private off-hours
    # presence is never leaked on a public unauthenticated door QR endpoint.
    if _is_outside_campus_hours(professor, reference_utc.astimezone(get_campus_tz()).time()):
        return _build_after_hours_cabin(professor, hours_label, reference_utc)

    card = _compute_status_for_professor(db, professor, reference_utc)
    is_minimal = professor.door_qr_detail_level == "MINIMAL"
    return PublicCabinResponse(
        **_build_public_cabin_identity(professor),
        live_status=card.live_status,
        status_subtitle=card.live_status.replace("_", " ").title() if is_minimal else card.status_subtitle,
        waiting_count=card.waiting_count,
        estimated_wait_mins=0 if is_minimal else card.estimated_wait_mins,
        next_free_estimate=card.next_free_estimate,
        campus_hours_label=hours_label,
        is_after_hours=False,
        server_time_utc=format_utc_timestamp(reference_utc),
    )
