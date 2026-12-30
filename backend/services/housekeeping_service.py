"""Lazy housekeeping, missed-turn cooldowns, and UTC/campus-timezone utilities.

Render Free Tier has no always-on worker, so expired rows are swept lazily at the
start of faculty and queue operations using indexed queries.
"""

from datetime import datetime, time, timedelta, timezone, tzinfo
import json
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.config import settings
from core.errors import SyncSpaceError
from models.queue import QueueEntry
from models.schedule import StatusOverride, Timetable
from models.system import DepartmentSettings, Notification
from models.user import User

CLASS_BLOCK_TYPES = ("LECTURE", "LAB")
DEFAULT_MAX_ACTIVE_QUEUES = 2
DEFAULT_COOLDOWN_MINS = 15
DEFAULT_SPAM_WINDOW_MINS = 5
DEFAULT_SPAM_MAX_ACTIONS = 6
MISSES_BEFORE_COOLDOWN = 2


def ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes (e.g. from SQLite) to timezone-aware UTC."""
    # Why: SQLite strips tzinfo on DateTime(timezone=True) columns; normalizing before
    # comparisons guarantees identical expiry behavior across tests and Neon PostgreSQL.
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def ensure_student_not_banned(student: User, now_utc: datetime) -> None:
    """Raise 403 ACCOUNT_RESTRICTED if the student has an active temporary Admin ban."""
    # Why: Shared restriction check blocks banned students from queues, slots, and flags.
    if student.banned_until is not None and ensure_utc(student.banned_until) > now_utc:
        raise SyncSpaceError(
            status_code=403,
            code="ACCOUNT_RESTRICTED",
            message="Your account is temporarily restricted from joining queues.",
            details={
                "banned_until": ensure_utc(student.banned_until).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "ban_reason": student.ban_reason,
            },
        )


def get_campus_tz() -> tzinfo:
    """Resolve configured campus timezone with a Windows-safe Asia/Kolkata fallback."""
    try:
        return ZoneInfo(settings.CAMPUS_TIMEZONE)
    except ZoneInfoNotFoundError:
        if settings.CAMPUS_TIMEZONE == "Asia/Kolkata":
            return timezone(timedelta(hours=5, minutes=30))
        return timezone.utc


def get_department_settings(db: Session, department: str) -> DepartmentSettings:
    """Load configured guardrail limits for a department or return spec defaults."""
    row = db.execute(
        select(DepartmentSettings).where(DepartmentSettings.department == department)
    ).scalar_one_or_none()
    if row is not None:
        return row
    # Why: Keep queue guardrails functional even on fresh databases lacking a settings row.
    return DepartmentSettings(
        department=department,
        default_hours_start=time(8, 30, 0),
        default_hours_end=time(18, 0, 0),
        max_active_queues_per_student=DEFAULT_MAX_ACTIVE_QUEUES,
        missed_turn_cooldown_mins=DEFAULT_COOLDOWN_MINS,
        spam_window_mins=DEFAULT_SPAM_WINDOW_MINS,
        spam_max_actions=DEFAULT_SPAM_MAX_ACTIONS,
        override_audit_alerts=True,
    )


def apply_missed_turn_penalty(
    db: Session,
    student: User,
    now_utc: datetime,
) -> bool:
    """Increment consecutive misses and trigger a cooldown at the 2-miss threshold."""
    # Why: Two consecutive missed turns trigger a temporary cooldown so repeated
    # no-shows or ignored call-ins cannot stall faculty office hours.
    reference_utc = ensure_utc(now_utc)
    student.consecutive_misses += 1
    if student.consecutive_misses < MISSES_BEFORE_COOLDOWN:
        return False

    dept_settings = get_department_settings(db, student.department)
    cooldown_mins = dept_settings.missed_turn_cooldown_mins
    cooldown_until = reference_utc + timedelta(minutes=cooldown_mins)
    student.cooldown_until = cooldown_until
    payload = {
        "cooldown_until": cooldown_until.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "consecutive_misses": student.consecutive_misses,
    }
    db.add(
        Notification(
            user_id=student.id,
            notif_type="ACCOUNT_RESTRICTION",
            title="Temporary queue cooldown applied",
            body=(
                f"You missed {student.consecutive_misses} turns in a row. "
                f"You can join queues again in {cooldown_mins} minutes."
            ),
            payload_json=json.dumps(payload),
        )
    )
    return True


def expire_stale_overrides(
    db: Session,
    now_utc: datetime,
    prof_id: int | None = None,
) -> int:
    """Deactivate active status overrides whose server UTC expiry has passed."""
    # Why: Lazy cleanup with SKIP LOCKED guarantees manual overrides expire once without
    # deadlocking or blocking concurrent read polls on PostgreSQL.
    reference_utc = ensure_utc(now_utc)
    stmt = select(StatusOverride).where(
        StatusOverride.is_active.is_(True),
        StatusOverride.expires_at <= reference_utc,
    )
    if prof_id is not None:
        stmt = stmt.where(StatusOverride.prof_id == prof_id)

    # Why: SKIP LOCKED expires stale overrides once without blocking concurrent read polls.
    stmt = stmt.with_for_update(skip_locked=True)
    expired_rows = db.execute(stmt).scalars().all()
    for override in expired_rows:
        override.is_active = False

    if expired_rows:
        db.flush()
    return len(expired_rows)


def _expire_single_queue_entry(
    db: Session,
    entry: QueueEntry,
    deadline_key: str,
    reference_utc: datetime,
) -> bool:
    deadline = getattr(entry, deadline_key)
    # Why: Compare normalized UTC in Python so SQLite naive timestamps match PostgreSQL.
    if deadline is None or ensure_utc(deadline) >= reference_utc:
        return False
    entry.status = "NO_SHOW"
    if entry.student_id is not None:
        # Why: Lock the student row so missed-turn increments serialize cleanly against accept_call.
        student = db.execute(
            select(User).where(User.id == entry.student_id).with_for_update()
        ).scalar_one_or_none()
        if student is not None:
            apply_missed_turn_penalty(db, student, reference_utc)
    return True


def _expire_queue_window(
    db: Session,
    status: str,
    deadline_column,
    now_utc: datetime,
    prof_id: int | None = None,
) -> int:
    """Expire CALLED or ON_THE_WAY entries past their server UTC deadline."""
    reference_utc = ensure_utc(now_utc)
    stmt = select(QueueEntry).where(
        QueueEntry.status == status,
        deadline_column.is_not(None),
    )
    if prof_id is not None:
        stmt = stmt.where(QueueEntry.prof_id == prof_id)

    # Why: SKIP LOCKED prevents concurrent polls from double-counting missed turns.
    stmt = stmt.with_for_update(skip_locked=True)
    candidates = db.execute(stmt).scalars().all()
    expired_count = sum(
        1
        for entry in candidates
        if _expire_single_queue_entry(db, entry, deadline_column.key, reference_utc)
    )
    if expired_count:
        db.flush()
    return expired_count


def expire_stale_call_ins(
    db: Session,
    now_utc: datetime,
    prof_id: int | None = None,
) -> int:
    """Transition CALLED entries past accept_expires_at to NO_SHOW lazily."""
    # Why: Lazy sweep ensures unanswered 2-minute call-ins never block the queue indefinitely.
    return _expire_queue_window(db, "CALLED", QueueEntry.accept_expires_at, now_utc, prof_id)


def expire_stale_arrivals(
    db: Session,
    now_utc: datetime,
    prof_id: int | None = None,
) -> int:
    """Transition ON_THE_WAY entries past arrival_expires_at to NO_SHOW lazily."""
    # Why: Prevents accepted students who never walk over from holding the cabin slot forever.
    return _expire_queue_window(db, "ON_THE_WAY", QueueEntry.arrival_expires_at, now_utc, prof_id)


def _zombie_close_reason(
    db: Session,
    entry: QueueEntry,
    professor: User,
    local_now: datetime,
    campus_tz: tzinfo,
) -> str | None:
    """Return a plain-English reason if an IN_MEETING entry ran past class start or hours."""
    if entry.meeting_started_at is None:
        return None
    started_local = ensure_utc(entry.meeting_started_at).astimezone(campus_tz)
    if started_local.date() < local_now.date():
        return "Auto-closed previous day's unfinished meeting session."

    class_blocks = db.execute(
        select(Timetable).where(
            Timetable.prof_id == professor.id,
            Timetable.day_of_week == local_now.weekday(),
            Timetable.is_cancelled.is_(False),
            Timetable.block_type.in_(CLASS_BLOCK_TYPES),
        )
    ).scalars().all()
    for block in class_blocks:
        if started_local.time() < block.start_time <= local_now.time():
            return f"Auto-closed meeting because {block.title} started."

    if professor.campus_only_visibility and started_local.time() < professor.campus_hours_end <= local_now.time():
        return "Auto-closed meeting after configured campus hours ended."
    return None


def _auto_close_zombie_entry(
    db: Session,
    entry: QueueEntry,
    local_now: datetime,
    campus_tz: tzinfo,
    reference_utc: datetime,
) -> bool:
    professor = db.get(User, entry.prof_id)
    if professor is None:
        return False
    reason = _zombie_close_reason(db, entry, professor, local_now, campus_tz)
    if reason is None:
        return False
    entry.status = "COMPLETED"
    entry.completed_at = reference_utc
    db.add(
        Notification(
            user_id=professor.id,
            notif_type="ZOMBIE_NUDGE",
            title="Meeting auto-closed",
            body=reason,
            payload_json=json.dumps({"entry_id": entry.id}),
        )
    )
    return True


def close_zombie_meetings(
    db: Session,
    now_utc: datetime,
    prof_id: int | None = None,
) -> int:
    """Auto-close unfinished IN_MEETING entries past class start or campus hours."""
    # Why: SKIP LOCKED avoids emitting duplicate ZOMBIE_NUDGE alerts across concurrent polls
    # while clearing forgotten meetings on Render Free Tier without background workers.
    reference_utc = ensure_utc(now_utc)
    campus_tz = get_campus_tz()
    local_now = reference_utc.astimezone(campus_tz)
    stmt = select(QueueEntry).where(QueueEntry.status == "IN_MEETING")
    if prof_id is not None:
        stmt = stmt.where(QueueEntry.prof_id == prof_id)

    # Why: SKIP LOCKED prevents duplicate ZOMBIE_NUDGE alerts across concurrent polls.
    stmt = stmt.with_for_update(skip_locked=True)
    closed_count = sum(
        1
        for entry in db.execute(stmt).scalars().all()
        if _auto_close_zombie_entry(db, entry, local_now, campus_tz, reference_utc)
    )
    if closed_count:
        db.flush()
    return closed_count


def run_lazy_housekeeping_in_tx(
    db: Session,
    now_utc: datetime,
    prof_id: int | None = None,
) -> int:
    """Run all lazy sweeps using flush() only so active row locks stay intact."""
    reference_utc = ensure_utc(now_utc)
    return (
        expire_stale_overrides(db, reference_utc, prof_id=prof_id)
        + expire_stale_call_ins(db, reference_utc, prof_id=prof_id)
        + expire_stale_arrivals(db, reference_utc, prof_id=prof_id)
        + close_zombie_meetings(db, reference_utc, prof_id=prof_id)
    )


def run_lazy_housekeeping(
    db: Session,
    now_utc: datetime | None = None,
    prof_id: int | None = None,
) -> int:
    """Run lightweight lazy sweeps and commit when any stale record changed."""
    reference_utc = ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)
    swept = run_lazy_housekeeping_in_tx(db, reference_utc, prof_id=prof_id)
    if swept:
        db.commit()
    return swept
