"""Department Admin governance, emergency overrides, bulk timetables, and moderation.

Every mutating admin operation executes atomically and writes an immutable `admin_logs`
record inside the same database transaction so audit history never drifts from state.
"""

from datetime import datetime, time, timedelta, timezone
import json

from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from core.errors import SyncSpaceError
from models.queue import CabinFlag, QueueActionLog, QueueEntry
from models.schedule import StatusOverride, Timetable, WeeklySlot
from models.system import AdminLog, DepartmentSettings, Notification
from models.user import User
from seed import seed_demo_data
from schemas.admin import (
    AdminBanStudentRequest,
    AdminFacultyDecisionResponse,
    AdminFacultyItem,
    AdminLeaveRequest,
    AdminLeaveResponse,
    AdminLogItem,
    AdminOverviewResponse,
    AdminResetQueueRequest,
    AdminResetQueueResponse,
    AdminStudentModerationResponse,
    BulkTimetableBlockItem,
    BulkTimetableRequest,
    BulkTimetableResponse,
    DemoResetCounts,
    DemoResetResponse,
    DepartmentSettingsResponse,
    FlaggedStudentItem,
    FlaggedStudentsResponse,
    PendingFacultyItem,
    TimetableConflictItem,
    UpdateDepartmentSettingsRequest,
)
from services.health_service import format_utc_timestamp
from services.housekeeping_service import (
    ensure_utc,
    get_campus_tz,
    get_department_settings,
    run_lazy_housekeeping,
    run_lazy_housekeeping_in_tx,
)
from services.queue_service import _repack_waiting_positions
from services.status_service import (
    _compute_status_for_professor,
    _resolve_override_expiry,
)

ACTIVE_QUEUE_STATES = ("WAITING", "CALLED", "ON_THE_WAY", "IN_MEETING", "PAUSED")
STUCK_QUEUE_STATES = ("IN_MEETING", "CALLED", "ON_THE_WAY")
RECENT_LOGS_LIMIT = 50
DEMO_RESET_DETAILS = (
    "Restored all demo accounts, queues, slots, overrides, and timetables to default seed state."
)
DEMO_RESET_MESSAGE = "Demo environment restored to its default seed state."
POSTGRES_TRUNCATE_SQL = (
    "TRUNCATE TABLE admin_logs, notifications, queue_action_logs, cabin_flags, "
    "weekly_slots, queue_entries, status_overrides, timetables, department_settings, users "
    "RESTART IDENTITY CASCADE"
)
RESET_MODELS_CHILD_TO_PARENT = (
    AdminLog,
    Notification,
    QueueActionLog,
    CabinFlag,
    WeeklySlot,
    QueueEntry,
    StatusOverride,
    Timetable,
    DepartmentSettings,
    User,
)


def _resolve_utc_now(now_utc: datetime | None) -> datetime:
    return ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)


def _format_optional_utc(value: datetime | None) -> str | None:
    return format_utc_timestamp(ensure_utc(value)) if value is not None else None


def _write_admin_log(
    db: Session,
    admin: User,
    action_type: str,
    target_user_id: int | None,
    details: str,
) -> None:
    # Why: Write audit logs inside the mutating transaction so state changes and audit
    # records commit or roll back together atomically.
    db.add(
        AdminLog(
            admin_id=admin.id,
            action_type=action_type,
            target_user_id=target_user_id,
            details=details,
        )
    )


def _lock_user_with_role(
    db: Session,
    user_id: int,
    expected_role: str,
    require_approved: bool = False,
) -> User:
    stmt = select(User).where(User.id == user_id, User.role == expected_role)
    if require_approved:
        stmt = stmt.where(User.approval_status == "APPROVED")
    # Why: Row-level lock serializes admin overrides against concurrent faculty/student edits.
    user = db.execute(stmt.with_for_update()).scalar_one_or_none()
    if user is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message=f"{expected_role.title()} account not found.",
        )
    return user


def _serialize_pending_faculty(user: User) -> PendingFacultyItem:
    return PendingFacultyItem(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        department=user.department,
        roll_or_faculty_id=user.roll_or_faculty_id,
        designation=user.designation,
        cabin_number=user.cabin_number,
        approval_status=user.approval_status,
        created_at=format_utc_timestamp(ensure_utc(user.created_at)),
    )


def _build_admin_faculty_item(
    db: Session,
    professor: User,
    reference_utc: datetime,
) -> AdminFacultyItem:
    card = _compute_status_for_professor(db, professor, reference_utc)
    meeting = db.execute(
        select(QueueEntry)
        .where(QueueEntry.prof_id == professor.id, QueueEntry.status == "IN_MEETING")
        .limit(1)
    ).scalar_one_or_none()
    duration_mins: int | None = None
    is_zombie = False
    if meeting is not None and meeting.meeting_started_at is not None:
        elapsed = reference_utc - ensure_utc(meeting.meeting_started_at)
        duration_mins = max(int(elapsed.total_seconds() // 60), 0)
        is_zombie = duration_mins >= professor.zombie_nudge_mins

    return AdminFacultyItem(
        id=professor.id,
        full_name=professor.full_name,
        email=professor.email,
        designation=professor.designation,
        department=professor.department,
        cabin_number=professor.cabin_number,
        approval_status=professor.approval_status,
        live_status=card.live_status,
        status_subtitle=card.status_subtitle,
        queue_mode=professor.queue_mode,
        waiting_count=card.waiting_count,
        active_meeting_entry_id=meeting.id if meeting else None,
        active_meeting_duration_mins=duration_mins,
        is_zombie_warning=is_zombie,
    )


def _load_recent_logs(db: Session) -> list[AdminLogItem]:
    logs = db.execute(
        select(AdminLog)
        .order_by(AdminLog.created_at.desc(), AdminLog.id.desc())
        .limit(RECENT_LOGS_LIMIT)
    ).scalars().all()
    user_ids = {
        uid
        for row in logs
        for uid in (row.admin_id, row.target_user_id)
        if uid is not None
    }
    names = (
        {
            uid: name
            for uid, name in db.execute(select(User.id, User.full_name).where(User.id.in_(user_ids))).all()
        }
        if user_ids
        else {}
    )
    return [
        AdminLogItem(
            id=row.id,
            admin_id=row.admin_id,
            admin_name=names.get(row.admin_id) if row.admin_id is not None else None,
            action_type=row.action_type,
            target_user_id=row.target_user_id,
            target_user_name=names.get(row.target_user_id) if row.target_user_id is not None else None,
            details=row.details,
            created_at=format_utc_timestamp(ensure_utc(row.created_at)),
        )
        for row in logs
    ]


def get_admin_overview(
    db: Session,
    admin: User,
    now_utc: datetime | None = None,
) -> AdminOverviewResponse:
    """Return pending faculty approvals, live department faculty status, and audit logs."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep clears expired overrides and zombie sessions before building overview.
    run_lazy_housekeeping(db, now_utc=reference_utc)

    pending_rows = db.execute(
        select(User)
        .where(
            User.role == "PROFESSOR",
            User.department == admin.department,
            User.approval_status == "PENDING",
        )
        .order_by(User.created_at.asc(), User.id.asc())
    ).scalars().all()
    approved_rows = db.execute(
        select(User)
        .where(
            User.role == "PROFESSOR",
            User.department == admin.department,
            User.approval_status == "APPROVED",
        )
        .order_by(User.full_name.asc())
    ).scalars().all()
    return AdminOverviewResponse(
        pending_faculty=[_serialize_pending_faculty(row) for row in pending_rows],
        faculty=[_build_admin_faculty_item(db, prof, reference_utc) for prof in approved_rows],
        recent_logs=_load_recent_logs(db),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def decide_faculty_approval(
    db: Session,
    admin: User,
    prof_id: int,
    approved: bool,
    now_utc: datetime | None = None,
) -> AdminFacultyDecisionResponse:
    """Approve or reject a faculty account and record the decision in admin_logs."""
    reference_utc = _resolve_utc_now(now_utc)
    professor = _lock_user_with_role(db, prof_id, "PROFESSOR")
    professor.approval_status = "APPROVED" if approved else "REJECTED"
    action_type = "FACULTY_APPROVED" if approved else "FACULTY_REJECTED"
    _write_admin_log(
        db,
        admin,
        action_type,
        professor.id,
        f"{action_type.replace('_', ' ').title()}: {professor.full_name} ({professor.email})",
    )
    db.commit()
    db.refresh(professor)
    return AdminFacultyDecisionResponse(
        professor=_serialize_pending_faculty(professor),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _cancel_today_slots_for_leave(
    db: Session,
    professor: User,
    local_today,
    reason: str,
) -> tuple[int, set[int]]:
    stmt = select(WeeklySlot).where(
        WeeklySlot.prof_id == professor.id,
        WeeklySlot.slot_date == local_today,
        WeeklySlot.status.in_(("OPEN", "BOOKED")),
    )
    # Why: Lock today's OPEN/BOOKED slots so a student cannot book simultaneously during leave.
    slots = db.execute(stmt.with_for_update()).scalars().all()
    notified: set[int] = set()
    for slot in slots:
        was_booked_by = slot.booked_by_student_id if slot.status == "BOOKED" else None
        slot.status = "CANCELLED_BY_FACULTY"
        slot.cancel_reason = reason
        if was_booked_by is not None:
            notified.add(was_booked_by)
            db.add(
                Notification(
                    user_id=was_booked_by,
                    notif_type="SLOT_CANCELLED",
                    title=f"Slot cancelled — {professor.full_name} on leave",
                    body=f"Your {slot.start_time.strftime('%H:%M')} slot today was cancelled. Reason: {reason}",
                    payload_json=json.dumps({"slot_id": slot.id, "prof_id": professor.id}),
                )
            )
    return len(slots), notified


def _drain_active_queue_for_leave(
    db: Session,
    professor: User,
    reason: str,
) -> tuple[int, set[int]]:
    stmt = select(QueueEntry).where(
        QueueEntry.prof_id == professor.id,
        QueueEntry.status.in_(ACTIVE_QUEUE_STATES),
    )
    # Why: Lock every active queue row so emergency leave drains the line atomically.
    entries = db.execute(stmt.with_for_update()).scalars().all()
    notified: set[int] = set()
    for entry in entries:
        entry.status = "CANCELLED"
        entry.called_at = None
        entry.accept_expires_at = None
        entry.arrival_expires_at = None
        if entry.student_id is not None:
            notified.add(entry.student_id)
            db.add(
                Notification(
                    user_id=entry.student_id,
                    notif_type="LEAVE_ALERT",
                    title=f"{professor.full_name} is on emergency leave",
                    body=f"Your queue ticket was cancelled by the department. Reason: {reason}",
                    payload_json=json.dumps({"entry_id": entry.id, "prof_id": professor.id}),
                )
            )
    return len(entries), notified


def _replace_with_admin_leave_override(
    db: Session,
    admin: User,
    professor: User,
    payload: AdminLeaveRequest,
    reference_utc: datetime,
) -> datetime:
    expires_at = _resolve_override_expiry(db, professor, payload.duration, None, reference_utc)
    stmt = select(StatusOverride).where(
        StatusOverride.prof_id == professor.id,
        StatusOverride.is_active.is_(True),
    )
    # Why: Lock prior active overrides so the Admin ON_LEAVE record supersedes them cleanly.
    prior_overrides = db.execute(stmt.with_for_update()).scalars().all()
    for prior in prior_overrides:
        prior.is_active = False
    db.add(
        StatusOverride(
            prof_id=professor.id,
            status="ON_LEAVE",
            expiry_rule=payload.duration,
            reason=payload.reason,
            set_by_user_id=admin.id,
            set_by_role="ADMIN",
            is_active=True,
            expires_at=expires_at,
        )
    )
    return expires_at


def _log_emergency_leave(
    db: Session,
    admin: User,
    professor: User,
    payload: AdminLeaveRequest,
    cancelled_slots: int,
    drained_queue: int,
) -> None:
    details = (
        f"Marked {professor.full_name} ON_LEAVE ({payload.duration}): {payload.reason}. "
        f"Cancelled {cancelled_slots} slots, drained {drained_queue} queue entries."
    )
    _write_admin_log(db, admin, "EMERGENCY_LEAVE", professor.id, details)


def mark_faculty_on_leave(
    db: Session,
    admin: User,
    prof_id: int,
    payload: AdminLeaveRequest,
    now_utc: datetime | None = None,
) -> AdminLeaveResponse:
    """Mark faculty ON_LEAVE, cancel today's slots, drain active queue, and write audit log."""
    reference_utc = _resolve_utc_now(now_utc)
    professor = _lock_user_with_role(db, prof_id, "PROFESSOR", require_approved=True)
    # Why: Lazy sweep inside the locked transaction clears stale timers before leave drain.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc, prof_id=professor.id)
    expires_at = _replace_with_admin_leave_override(db, admin, professor, payload, reference_utc)
    local_today = reference_utc.astimezone(get_campus_tz()).date()
    cancelled_slots, slot_students = _cancel_today_slots_for_leave(db, professor, local_today, payload.reason)
    drained_queue, queue_students = _drain_active_queue_for_leave(db, professor, payload.reason)
    _log_emergency_leave(db, admin, professor, payload, cancelled_slots, drained_queue)
    db.commit()
    return AdminLeaveResponse(
        prof_id=professor.id,
        live_status="ON_LEAVE",
        expires_at=format_utc_timestamp(expires_at),
        cancelled_slots_count=cancelled_slots,
        drained_queue_count=drained_queue,
        notified_students_count=len(slot_students | queue_students),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _close_single_stuck_entry(
    db: Session,
    entry: QueueEntry,
    professor: User,
    reason: str,
    reference_utc: datetime,
) -> None:
    if entry.status == "IN_MEETING":
        entry.status = "COMPLETED"
        entry.completed_at = reference_utc
    else:
        entry.status = "CANCELLED"
        entry.called_at = None
        entry.accept_expires_at = None
        entry.arrival_expires_at = None
    if entry.student_id is not None:
        db.add(
            Notification(
                user_id=entry.student_id,
                notif_type="GENERAL",
                title="Queue session reset by department",
                body=f"Your active session with {professor.full_name} was cleared. Reason: {reason}",
                payload_json=json.dumps({"entry_id": entry.id, "prof_id": professor.id}),
            )
        )


def _lock_stuck_entries(db: Session, prof_id: int) -> list[QueueEntry]:
    stmt = select(QueueEntry).where(
        QueueEntry.prof_id == prof_id,
        QueueEntry.status.in_(STUCK_QUEUE_STATES),
    )
    # Why: Lock stuck sessions so concurrent end-meeting/accept calls cannot collide with reset.
    return list(db.execute(stmt.with_for_update()).scalars().all())


def reset_faculty_queue(
    db: Session,
    admin: User,
    prof_id: int,
    payload: AdminResetQueueRequest,
    now_utc: datetime | None = None,
) -> AdminResetQueueResponse:
    """Close stuck IN_MEETING/CALLED/ON_THE_WAY sessions and log the reset atomically."""
    reference_utc = _resolve_utc_now(now_utc)
    professor = _lock_user_with_role(db, prof_id, "PROFESSOR", require_approved=True)
    stuck_entries = _lock_stuck_entries(db, professor.id)
    for entry in stuck_entries:
        _close_single_stuck_entry(db, entry, professor, payload.reason, reference_utc)
    remaining_waiting = _repack_waiting_positions(db, professor.id)
    details = (
        f"Reset stuck queue for {professor.full_name}: closed {len(stuck_entries)} entries. "
        f"Reason: {payload.reason}"
    )
    _write_admin_log(db, admin, "RESET_QUEUE", professor.id, details)
    db.commit()
    return AdminResetQueueResponse(
        prof_id=professor.id,
        closed_entries_count=len(stuck_entries),
        remaining_waiting_count=len(remaining_waiting),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _conflict_item(
    index: int,
    item: BulkTimetableBlockItem,
    reason: str,
    message: str,
) -> TimetableConflictItem:
    return TimetableConflictItem(
        index=index,
        prof_email=item.prof_email.lower(),
        day_of_week=item.day_of_week,
        start_time=item.start_time.strftime("%H:%M:%S"),
        end_time=item.end_time.strftime("%H:%M:%S"),
        room=item.room,
        reason=reason,
        message=message,
    )


def _times_overlap(start_a: time, end_a: time, start_b: time, end_b: time) -> bool:
    return start_a < end_b and end_a > start_b


def _check_block_conflicts(
    index: int,
    item: BulkTimetableBlockItem,
    prof: User | None,
    occupied_slots: list[tuple[int, int, time, time, str]],
) -> list[TimetableConflictItem]:
    if prof is None:
        return [_conflict_item(index, item, "PROFESSOR_NOT_FOUND", f"No faculty account found for {item.prof_email}.")]
    conflicts: list[TimetableConflictItem] = []
    room_key = item.room.strip().lower()
    span = f"{item.start_time.strftime('%H:%M')}–{item.end_time.strftime('%H:%M')}"
    for occ_prof_id, occ_day, occ_start, occ_end, occ_room in occupied_slots:
        if occ_day != item.day_of_week or not _times_overlap(item.start_time, item.end_time, occ_start, occ_end):
            continue
        if occ_prof_id == prof.id:
            conflicts.append(_conflict_item(index, item, "FACULTY_TIME_CONFLICT", f"{prof.full_name} already has a block overlapping {span}."))
        elif occ_room == room_key:
            conflicts.append(_conflict_item(index, item, "ROOM_TIME_CONFLICT", f"Room {item.room} is already booked overlapping {span}."))
    return conflicts


def _load_bulk_validation_context(
    db: Session,
    blocks: list[BulkTimetableBlockItem],
) -> tuple[dict[str, User], list[tuple[int, int, time, time, str]]]:
    emails = {item.prof_email.lower() for item in blocks}
    professors = db.execute(select(User).where(User.role == "PROFESSOR", User.email.in_(emails))).scalars().all()
    days = {item.day_of_week for item in blocks}
    existing = db.execute(
        select(Timetable).where(Timetable.day_of_week.in_(days), Timetable.is_cancelled.is_(False))
    ).scalars().all()
    occupied = [(b.prof_id, b.day_of_week, b.start_time, b.end_time, b.room.strip().lower()) for b in existing]
    return {p.email.lower(): p for p in professors}, occupied


def _build_bulk_rows(
    blocks: list[BulkTimetableBlockItem],
    prof_by_email: dict[str, User],
    occupied: list[tuple[int, int, time, time, str]],
) -> tuple[list[TimetableConflictItem], list[Timetable]]:
    conflicts: list[TimetableConflictItem] = []
    ready_rows: list[Timetable] = []
    for index, item in enumerate(blocks):
        prof = prof_by_email.get(item.prof_email.lower())
        found = _check_block_conflicts(index, item, prof, occupied)
        if found:
            conflicts.extend(found)
            continue
        occupied.append((prof.id, item.day_of_week, item.start_time, item.end_time, item.room.strip().lower()))
        ready_rows.append(
            Timetable(
                prof_id=prof.id,
                day_of_week=item.day_of_week,
                start_time=item.start_time,
                end_time=item.end_time,
                block_type=item.block_type,
                title=item.title,
                room=item.room,
            )
        )
    return conflicts, ready_rows


def upload_bulk_timetables(
    db: Session,
    admin: User,
    payload: BulkTimetableRequest,
    now_utc: datetime | None = None,
) -> BulkTimetableResponse:
    """Validate and optionally insert bulk timetable blocks atomically."""
    reference_utc = _resolve_utc_now(now_utc)
    prof_by_email, occupied = _load_bulk_validation_context(db, payload.blocks)
    conflicts, ready_rows = _build_bulk_rows(payload.blocks, prof_by_email, occupied)
    if conflicts or payload.validate_only:
        return BulkTimetableResponse(
            valid=not conflicts,
            conflicts=conflicts,
            inserted_count=0,
            server_time_utc=format_utc_timestamp(reference_utc),
        )
    db.add_all(ready_rows)
    _write_admin_log(
        db,
        admin,
        "BULK_TIMETABLE_UPLOAD",
        None,
        f"Uploaded {len(ready_rows)} timetable blocks without conflicts.",
    )
    db.commit()
    return BulkTimetableResponse(
        valid=True,
        conflicts=[],
        inserted_count=len(ready_rows),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _count_recent_spam_actions(
    db: Session,
    student_ids: list[int],
    cutoff_utc: datetime,
) -> dict[int, int]:
    if not student_ids:
        return {}
    rows = db.execute(
        select(QueueActionLog.student_id, QueueActionLog.created_at).where(
            QueueActionLog.student_id.in_(student_ids)
        )
    ).all()
    counts: dict[int, int] = {}
    for student_id, created_at in rows:
        if ensure_utc(created_at) >= cutoff_utc:
            counts[student_id] = counts.get(student_id, 0) + 1
    return counts


def _serialize_flagged_student(student: User, spam_count: int) -> FlaggedStudentItem:
    return FlaggedStudentItem(
        id=student.id,
        full_name=student.full_name,
        email=student.email,
        department=student.department,
        roll_or_faculty_id=student.roll_or_faculty_id,
        consecutive_misses=student.consecutive_misses,
        recent_spam_actions=spam_count,
        cooldown_until=_format_optional_utc(student.cooldown_until),
        banned_until=_format_optional_utc(student.banned_until),
        ban_reason=student.ban_reason,
    )


def list_flagged_students(
    db: Session,
    admin: User,
    now_utc: datetime | None = None,
) -> FlaggedStudentsResponse:
    """List students with missed turns, active bans/cooldowns, or spam-rate activity."""
    reference_utc = _resolve_utc_now(now_utc)
    dept_settings = get_department_settings(db, admin.department)
    cutoff_utc = reference_utc - timedelta(minutes=dept_settings.spam_window_mins)
    students = db.execute(
        select(User)
        .where(User.role == "STUDENT", User.department == admin.department)
        .order_by(User.consecutive_misses.desc(), User.full_name.asc())
    ).scalars().all()
    spam_counts = _count_recent_spam_actions(db, [s.id for s in students], cutoff_utc)

    flagged: list[FlaggedStudentItem] = []
    for student in students:
        spam = spam_counts.get(student.id, 0)
        is_banned = student.banned_until is not None and ensure_utc(student.banned_until) > reference_utc
        is_cooled = student.cooldown_until is not None and ensure_utc(student.cooldown_until) > reference_utc
        if student.consecutive_misses > 0 or is_banned or is_cooled or spam >= dept_settings.spam_max_actions:
            flagged.append(_serialize_flagged_student(student, spam))

    return FlaggedStudentsResponse(
        students=flagged,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _drain_banned_student_queues(db: Session, student_id: int) -> int:
    stmt = (
        select(QueueEntry)
        .where(
            QueueEntry.student_id == student_id,
            QueueEntry.status.in_(ACTIVE_QUEUE_STATES),
        )
        .order_by(QueueEntry.id.asc())
    )
    # Why: Lock banned student's active entries in ascending ID order so queues clear cleanly.
    entries = db.execute(stmt.with_for_update()).scalars().all()
    affected_profs: set[int] = set()
    for entry in entries:
        entry.status = "CANCELLED"
        entry.called_at = None
        entry.accept_expires_at = None
        entry.arrival_expires_at = None
        affected_profs.add(entry.prof_id)
    for prof_id in sorted(affected_profs):
        _repack_waiting_positions(db, prof_id)
    return len(entries)


def _add_restriction_notice(db: Session, user_id: int, title: str, body: str, payload: dict) -> None:
    db.add(
        Notification(
            user_id=user_id,
            notif_type="ACCOUNT_RESTRICTION",
            title=title,
            body=body,
            payload_json=json.dumps(payload),
        )
    )


def ban_student(
    db: Session,
    admin: User,
    student_id: int,
    payload: AdminBanStudentRequest,
    now_utc: datetime | None = None,
) -> AdminStudentModerationResponse:
    """Temporarily restrict a student account, drain active queues, and log the ban."""
    reference_utc = _resolve_utc_now(now_utc)
    student = _lock_user_with_role(db, student_id, "STUDENT")
    banned_until = reference_utc + timedelta(hours=payload.duration_hours)
    student.banned_until = banned_until
    student.ban_reason = payload.reason
    drained = _drain_banned_student_queues(db, student.id)
    body = f"Queue and slot access paused for {payload.duration_hours} hours. Reason: {payload.reason}"
    _add_restriction_notice(db, student.id, "Account temporarily restricted", body, {"banned_until": format_utc_timestamp(banned_until)})
    details = f"Banned {student.full_name} for {payload.duration_hours}h: {payload.reason}. Drained {drained} queues."
    _write_admin_log(db, admin, "STUDENT_BANNED", student.id, details)
    db.commit()
    db.refresh(student)
    return AdminStudentModerationResponse(
        student=_serialize_flagged_student(student, 0),
        drained_queue_count=drained,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def unban_student(
    db: Session,
    admin: User,
    student_id: int,
    now_utc: datetime | None = None,
) -> AdminStudentModerationResponse:
    """Lift a student's temporary ban, cooldown, and consecutive miss counter."""
    reference_utc = _resolve_utc_now(now_utc)
    student = _lock_user_with_role(db, student_id, "STUDENT")
    student.banned_until = None
    student.ban_reason = None
    student.cooldown_until = None
    student.consecutive_misses = 0
    body = "Your SyncSpace queue and slot booking access has been restored by the department."
    _add_restriction_notice(db, student.id, "Account restriction lifted", body, {})
    details = f"Lifted restriction and cooldown for {student.full_name} ({student.email})."
    _write_admin_log(db, admin, "STUDENT_UNBANNED", student.id, details)
    db.commit()
    db.refresh(student)
    return AdminStudentModerationResponse(
        student=_serialize_flagged_student(student, 0),
        drained_queue_count=0,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _serialize_settings(row: DepartmentSettings, reference_utc: datetime) -> DepartmentSettingsResponse:
    updated_dt = row.updated_at if row.updated_at is not None else reference_utc
    return DepartmentSettingsResponse(
        department=row.department,
        default_hours_start=row.default_hours_start.strftime("%H:%M:%S"),
        default_hours_end=row.default_hours_end.strftime("%H:%M:%S"),
        max_active_queues_per_student=row.max_active_queues_per_student,
        missed_turn_cooldown_mins=row.missed_turn_cooldown_mins,
        spam_window_mins=row.spam_window_mins,
        spam_max_actions=row.spam_max_actions,
        override_audit_alerts=row.override_audit_alerts,
        updated_at=format_utc_timestamp(ensure_utc(updated_dt)),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def get_admin_settings(
    db: Session,
    admin: User,
    now_utc: datetime | None = None,
) -> DepartmentSettingsResponse:
    """Read department-wide guardrail defaults."""
    reference_utc = _resolve_utc_now(now_utc)
    row = get_department_settings(db, admin.department)
    return _serialize_settings(row, reference_utc)


def _lock_or_create_settings(db: Session, department: str) -> DepartmentSettings:
    stmt = select(DepartmentSettings).where(DepartmentSettings.department == department)
    # Why: Row-level lock serializes concurrent department guardrail updates cleanly.
    row = db.execute(stmt.with_for_update()).scalar_one_or_none()
    if row is None:
        row = DepartmentSettings(department=department)
        db.add(row)
        db.flush()
    return row


def update_admin_settings(
    db: Session,
    admin: User,
    payload: UpdateDepartmentSettingsRequest,
    now_utc: datetime | None = None,
) -> DepartmentSettingsResponse:
    """Update department-wide guardrail defaults and record an admin_logs entry."""
    reference_utc = _resolve_utc_now(now_utc)
    row = _lock_or_create_settings(db, admin.department)
    updates = payload.model_dump(exclude_none=True)
    for key, value in updates.items():
        setattr(row, key, value)
    if row.default_hours_end <= row.default_hours_start:
        # Why: Explicit rollback clears dirty ORM attributes before returning 422.
        db.rollback()
        raise SyncSpaceError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="default_hours_end must be strictly after default_hours_start.",
        )
    row.updated_at = reference_utc
    summary = ", ".join(sorted(updates)) or "no-op"
    _write_admin_log(db, admin, "SETTINGS_UPDATED", None, f"Updated department settings for {admin.department}: {summary}.")
    db.commit()
    db.refresh(row)
    return _serialize_settings(row, reference_utc)


def clear_all_tables_for_reset(db: Session) -> None:
    """Wipe all demo tables and reset primary-key sequences for deterministic re-seeding."""
    # Why: PostgreSQL supports transactional TRUNCATE ... RESTART IDENTITY CASCADE, while
    # SQLite tests require child-to-parent DELETE plus sqlite_sequence clearing; resetting
    # identity sequences keeps the logged-in Admin JWT (id=9) and Cabin QR IDs (4-8) valid.
    dialect_name = db.get_bind().dialect.name
    if dialect_name == "postgresql":
        db.execute(text(POSTGRES_TRUNCATE_SQL))
        return

    for model in RESET_MODELS_CHILD_TO_PARENT:
        db.execute(delete(model))

    if dialect_name == "sqlite":
        seq_table = db.execute(
            text("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'")
        ).scalar_one_or_none()
        if seq_table is not None:
            db.execute(text("DELETE FROM sqlite_sequence"))


def _collect_demo_reset_counts(db: Session) -> DemoResetCounts:
    """Count key rows present immediately after restoring default demo seed data."""
    # Why: Snapshot counts inside the reset transaction so the response reflects committed seed state.
    students = int(db.execute(select(func.count(User.id)).where(User.role == "STUDENT")).scalar_one())
    faculty = int(db.execute(select(func.count(User.id)).where(User.role == "PROFESSOR")).scalar_one())
    admins = int(db.execute(select(func.count(User.id)).where(User.role == "ADMIN")).scalar_one())
    queue_entries = int(db.execute(select(func.count(QueueEntry.id))).scalar_one())
    weekly_slots = int(db.execute(select(func.count(WeeklySlot.id))).scalar_one())
    return DemoResetCounts(
        students=students,
        faculty=faculty,
        admins=admins,
        queue_entries=queue_entries,
        weekly_slots=weekly_slots,
    )


def _resolve_post_reset_admin_id(db: Session, admin_email: str) -> int | None:
    """Find the re-seeded admin ID for audit logging after tables are rebuilt."""
    # Why: Look up the re-seeded admin by email (falling back to the first ADMIN or None)
    # to prevent a foreign-key violation if a non-seeded admin ever runs a demo reset.
    matched_id = db.execute(
        select(User.id).where(User.email == admin_email, User.role == "ADMIN")
    ).scalar_one_or_none()
    if matched_id is not None:
        return matched_id
    return db.execute(
        select(User.id).where(User.role == "ADMIN").order_by(User.id.asc()).limit(1)
    ).scalar_one_or_none()


def reset_demo_environment(
    db: Session,
    admin_user: User,
    now_utc: datetime | None = None,
) -> DemoResetResponse:
    """Restore every table to default seed state and record a DEMO_RESET audit log."""
    reference_utc = _resolve_utc_now(now_utc)
    admin_email = admin_user.email

    # Why: Clear, re-seed, and audit-log inside one atomic transaction so any failure rolls
    # back cleanly instead of leaving the demo database partially wiped.
    try:
        clear_all_tables_for_reset(db)
        # Why: Expunge pre-reset ORM objects (such as User id=9) so SQLAlchemy's identity
        # map does not collide when seed_demo_data flushes fresh rows with the same IDs.
        db.expunge_all()
        seed_demo_data(db)
        resolved_admin_id = _resolve_post_reset_admin_id(db, admin_email)
        db.add(
            AdminLog(
                admin_id=resolved_admin_id,
                action_type="DEMO_RESET",
                target_user_id=None,
                details=DEMO_RESET_DETAILS,
            )
        )
        counts = _collect_demo_reset_counts(db)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return DemoResetResponse(
        status="reset_complete",
        message=DEMO_RESET_MESSAGE,
        counts=counts,
        server_time_utc=format_utc_timestamp(reference_utc),
    )
