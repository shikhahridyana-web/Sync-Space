"""Atomic weekly slot listing, booking, and cancellation service.

Every booking runs inside a row-locked transaction (`SELECT ... FOR UPDATE`) paired
with a student self-overlap check and IntegrityError fallback so concurrent requests
cannot double-book a slot or overlap a student's own schedule.
"""

from datetime import date, datetime, time, timedelta, timezone
import json

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core.errors import SyncSpaceError
from models.schedule import WeeklySlot
from models.system import Notification
from models.user import User
from schemas.slot import (
    BookSlotRequest,
    CancelSlotRequest,
    FacultySlotsListResponse,
    SlotActionResponse,
    StudentBookingResponse,
    StudentBookingsListResponse,
    WeeklySlotResponse,
)
from services.health_service import format_utc_timestamp
from services.housekeeping_service import (
    ensure_student_not_banned,
    ensure_utc,
    get_campus_tz,
    run_lazy_housekeeping,
    run_lazy_housekeeping_in_tx,
)
from services.status_service import _get_approved_professor


def _resolve_utc_now(now_utc: datetime | None) -> datetime:
    return ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)


def _format_hms(value: time) -> str:
    return value.strftime("%H:%M:%S")


def _format_hm(value: time) -> str:
    return value.strftime("%H:%M")


def _times_overlap(start_a: time, end_a: time, start_b: time, end_b: time) -> bool:
    return start_a < end_b and end_a > start_b


def _find_student_conflict(
    slot: WeeklySlot,
    student_bookings: list[tuple[WeeklySlot, str]],
) -> tuple[bool, str | None]:
    for booked, prof_name in student_bookings:
        if booked.id == slot.id or booked.slot_date != slot.slot_date:
            continue
        if _times_overlap(booked.start_time, booked.end_time, slot.start_time, slot.end_time):
            detail = f"Conflicts with {prof_name} ({_format_hm(booked.start_time)}–{_format_hm(booked.end_time)})"
            return True, detail
    return False, None


def _load_student_bookings_in_range(
    db: Session,
    student_id: int,
    start_date: date,
    end_date_exclusive: date,
) -> list[tuple[WeeklySlot, str]]:
    rows = db.execute(
        select(WeeklySlot, User.full_name)
        .join(User, User.id == WeeklySlot.prof_id)
        .where(
            WeeklySlot.booked_by_student_id == student_id,
            WeeklySlot.status == "BOOKED",
            WeeklySlot.slot_date >= start_date,
            WeeklySlot.slot_date < end_date_exclusive,
        )
    ).all()
    return [(slot, prof_name) for slot, prof_name in rows]


def _can_view_slot_private_fields(slot: WeeklySlot, current_user: User) -> bool:
    return (
        slot.booked_by_student_id == current_user.id
        or current_user.role == "ADMIN"
        or (current_user.role == "PROFESSOR" and current_user.id == slot.prof_id)
    )


def _build_slot_fields(
    slot: WeeklySlot,
    professor: User,
    current_user: User,
    student_names: dict[int, str],
    student_bookings: list[tuple[WeeklySlot, str]],
) -> dict[str, object]:
    is_booked_by_me = slot.status == "BOOKED" and slot.booked_by_student_id == current_user.id
    can_view_private = _can_view_slot_private_fields(slot, current_user)
    has_conflict, conflict_details = (
        _find_student_conflict(slot, student_bookings)
        if current_user.role == "STUDENT" and not is_booked_by_me
        else (False, None)
    )
    return {
        "id": slot.id,
        "prof_id": slot.prof_id,
        "professor_name": professor.full_name,
        "professor_cabin": professor.cabin_number,
        "slot_date": slot.slot_date.isoformat(),
        "start_time": _format_hms(slot.start_time),
        "end_time": _format_hms(slot.end_time),
        "status": slot.status,
        "is_booked_by_me": is_booked_by_me,
        "has_my_conflict": has_conflict,
        "conflict_details": conflict_details,
        "booked_student_name": (
            student_names.get(slot.booked_by_student_id)
            if can_view_private and slot.booked_by_student_id is not None
            else None
        ),
        "purpose": slot.purpose if can_view_private else None,
        "group_size": slot.group_size if can_view_private else 1,
    }


def _serialize_slot_item(
    slot: WeeklySlot,
    professor: User,
    current_user: User,
    student_names: dict[int, str],
    student_bookings: list[tuple[WeeklySlot, str]],
    include_cancel_reason: bool = False,
) -> WeeklySlotResponse | StudentBookingResponse:
    payload = _build_slot_fields(slot, professor, current_user, student_names, student_bookings)
    if include_cancel_reason:
        return StudentBookingResponse(**payload, cancel_reason=slot.cancel_reason)
    return WeeklySlotResponse(**payload)


def _load_user_names(db: Session, user_ids: set[int]) -> dict[int, str]:
    if not user_ids:
        return {}
    rows = db.execute(select(User.id, User.full_name).where(User.id.in_(user_ids))).all()
    return {uid: name for uid, name in rows}


def _load_slots_in_range(
    db: Session,
    prof_id: int,
    start_date: date,
    end_date_exclusive: date,
) -> list[WeeklySlot]:
    return list(
        db.execute(
            select(WeeklySlot)
            .where(
                WeeklySlot.prof_id == prof_id,
                WeeklySlot.slot_date >= start_date,
                WeeklySlot.slot_date < end_date_exclusive,
            )
            .order_by(WeeklySlot.slot_date.asc(), WeeklySlot.start_time.asc(), WeeklySlot.id.asc())
        ).scalars().all()
    )


def list_faculty_slots(
    db: Session,
    current_user: User,
    prof_id: int,
    from_date: date | None = None,
    days: int = 7,
    now_utc: datetime | None = None,
) -> FacultySlotsListResponse:
    """List weekly slots for a professor with student conflict flags and privacy masking."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep keeps faculty overrides and timers fresh alongside slot reads.
    run_lazy_housekeeping(db, now_utc=reference_utc, prof_id=prof_id)
    professor = _get_approved_professor(db, prof_id)
    start_date = from_date or reference_utc.astimezone(get_campus_tz()).date()
    end_date_exclusive = start_date + timedelta(days=days)
    slots = _load_slots_in_range(db, prof_id, start_date, end_date_exclusive)
    student_names = _load_user_names(
        db,
        {s.booked_by_student_id for s in slots if s.booked_by_student_id is not None},
    )
    my_bookings = (
        _load_student_bookings_in_range(db, current_user.id, start_date, end_date_exclusive)
        if current_user.role == "STUDENT"
        else []
    )
    items = [_serialize_slot_item(s, professor, current_user, student_names, my_bookings) for s in slots]
    return FacultySlotsListResponse(
        prof_id=prof_id,
        slots=items,  # type: ignore[arg-type]
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def list_student_bookings(
    db: Session,
    student: User,
    now_utc: datetime | None = None,
) -> StudentBookingsListResponse:
    """List all booked and cancelled weekly slots associated with the student."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lazy sweep keeps faculty statuses accurate when listing student bookings.
    run_lazy_housekeeping(db, now_utc=reference_utc)
    rows = db.execute(
        select(WeeklySlot, User)
        .join(User, User.id == WeeklySlot.prof_id)
        .where(WeeklySlot.booked_by_student_id == student.id)
        .order_by(WeeklySlot.slot_date.asc(), WeeklySlot.start_time.asc(), WeeklySlot.id.asc())
    ).all()
    student_names = {student.id: student.full_name}
    bookings = [
        _serialize_slot_item(slot, prof, student, student_names, [], include_cancel_reason=True)
        for slot, prof in rows
    ]
    return StudentBookingsListResponse(
        bookings=bookings,  # type: ignore[arg-type]
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def _lock_student(db: Session, student_id: int) -> User:
    # Why: Locking the student row serializes concurrent slot bookings across different
    # professors so self-overlap checks cannot race past each other.
    return db.execute(
        select(User).where(User.id == student_id).with_for_update()
    ).scalar_one()


def _lock_slot(db: Session, slot_id: int) -> WeeklySlot:
    # Why: Row-level lock (`SELECT ... FOR UPDATE`) prevents two students from booking
    # or cancelling the exact same weekly slot simultaneously.
    slot = db.execute(
        select(WeeklySlot).where(WeeklySlot.id == slot_id).with_for_update()
    ).scalar_one_or_none()
    if slot is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message="Weekly slot not found.",
        )
    return slot


def _ensure_slot_not_past(slot: WeeklySlot, reference_utc: datetime) -> None:
    local_now = reference_utc.astimezone(get_campus_tz())
    if slot.slot_date < local_now.date() or (
        slot.slot_date == local_now.date() and slot.end_time <= local_now.time()
    ):
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message="This slot time has already passed.",
        )


def _check_student_self_overlap(
    db: Session,
    student_id: int,
    target_slot: WeeklySlot,
) -> None:
    # Why: Self-overlap guard blocks a student from reserving two professors at the same
    # date and overlapping time window, preventing impossible double-bookings.
    rows = db.execute(
        select(WeeklySlot, User.full_name)
        .join(User, User.id == WeeklySlot.prof_id)
        .where(
            WeeklySlot.booked_by_student_id == student_id,
            WeeklySlot.status == "BOOKED",
            WeeklySlot.slot_date == target_slot.slot_date,
            WeeklySlot.id != target_slot.id,
        )
    ).all()
    for existing, prof_name in rows:
        if _times_overlap(existing.start_time, existing.end_time, target_slot.start_time, target_slot.end_time):
            raise SyncSpaceError(
                status_code=409,
                code="SLOT_OVERLAP",
                message=(
                    f"You already have a booking with {prof_name} from "
                    f"{_format_hm(existing.start_time)} to {_format_hm(existing.end_time)}."
                ),
                details={
                    "conflicting_slot_id": existing.id,
                    "professor_name": prof_name,
                    "slot_date": existing.slot_date.isoformat(),
                    "start_time": _format_hms(existing.start_time),
                    "end_time": _format_hms(existing.end_time),
                },
            )


def _apply_slot_booking(
    slot: WeeklySlot,
    student_id: int,
    payload: BookSlotRequest,
    reference_utc: datetime,
) -> None:
    slot.status = "BOOKED"
    slot.booked_by_student_id = student_id
    slot.purpose = payload.purpose
    slot.purpose_note = payload.purpose_note
    slot.group_size = payload.group_size
    slot.teammates_json = json.dumps(payload.teammates)
    slot.cancel_reason = None
    slot.booked_at = reference_utc


def _commit_slot_booking(db: Session, slot: WeeklySlot) -> None:
    try:
        db.commit()
    # Why: Converts DB unique-constraint collisions from concurrent workers into 409 SLOT_TAKEN.
    except IntegrityError as exc:
        db.rollback()
        raise SyncSpaceError(
            status_code=409,
            code="SLOT_TAKEN",
            message="This slot was just booked by another student. Refreshing open slots.",
        ) from exc
    db.refresh(slot)


def _build_slot_action_response(
    db: Session,
    slot: WeeklySlot,
    current_user: User,
    reference_utc: datetime,
) -> SlotActionResponse:
    professor = db.get(User, slot.prof_id)
    student_names = (
        _load_user_names(db, {slot.booked_by_student_id})
        if slot.booked_by_student_id is not None
        else {}
    )
    serialized = _serialize_slot_item(
        slot,
        professor,
        current_user,
        student_names,
        [],
        include_cancel_reason=True,
    )
    return SlotActionResponse(
        slot=serialized,  # type: ignore[arg-type]
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def book_weekly_slot(
    db: Session,
    student: User,
    slot_id: int,
    payload: BookSlotRequest,
    now_utc: datetime | None = None,
) -> SlotActionResponse:
    """Atomically book an OPEN weekly slot with row locking and self-overlap checks."""
    reference_utc = _resolve_utc_now(now_utc)
    locked_student = _lock_student(db, student.id)
    # Why: Lazy sweep clears expired turns/bans before validating eligibility to book.
    run_lazy_housekeeping_in_tx(db, now_utc=reference_utc)
    # Why: Enforce Admin temporary restrictions before allowing scheduled slot bookings.
    ensure_student_not_banned(locked_student, reference_utc)

    slot = _lock_slot(db, slot_id)
    if slot.status != "OPEN":
        raise SyncSpaceError(
            status_code=409,
            code="SLOT_TAKEN",
            message="This slot was just booked by another student. Refreshing open slots.",
        )
    _ensure_slot_not_past(slot, reference_utc)
    _check_student_self_overlap(db, locked_student.id, slot)
    _get_approved_professor(db, slot.prof_id)
    _apply_slot_booking(slot, locked_student.id, payload, reference_utc)
    _commit_slot_booking(db, slot)
    return _build_slot_action_response(db, slot, locked_student, reference_utc)


def _add_slot_cancelled_notification(
    db: Session,
    recipient_id: int,
    slot: WeeklySlot,
    actor_name: str,
    reason: str | None,
) -> None:
    note = f" Reason: {reason}" if reason else ""
    payload = {"slot_id": slot.id, "slot_date": slot.slot_date.isoformat(), "reason": reason}
    db.add(
        Notification(
            user_id=recipient_id,
            notif_type="SLOT_CANCELLED",
            title="Scheduled slot cancelled",
            body=(
                f"{actor_name} cancelled the {slot.slot_date.isoformat()} "
                f"({_format_hm(slot.start_time)}–{_format_hm(slot.end_time)}) slot.{note}"
            ),
            payload_json=json.dumps(payload),
        )
    )


def _cancel_as_student(
    db: Session,
    slot: WeeklySlot,
    student: User,
    reason: str | None,
) -> None:
    if slot.booked_by_student_id != student.id:
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="You can only cancel your own booked slots.",
        )
    if slot.status != "BOOKED":
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message=f"Cannot cancel a slot currently in status {slot.status}.",
        )
    slot.status = "CANCELLED_BY_STUDENT"
    slot.cancel_reason = reason
    _add_slot_cancelled_notification(db, slot.prof_id, slot, student.full_name, reason)


def _cancel_as_professor(
    db: Session,
    slot: WeeklySlot,
    professor: User,
    reason: str | None,
) -> None:
    if not professor.is_approved:
        raise SyncSpaceError(
            status_code=403,
            code="FACULTY_PENDING_APPROVAL",
            message="Your faculty account is awaiting Department Admin approval.",
            details={"approval_status": professor.approval_status},
        )
    if slot.prof_id != professor.id:
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="You can only cancel slots on your own schedule.",
        )
    if slot.status not in ("OPEN", "BOOKED"):
        raise SyncSpaceError(
            status_code=409,
            code="CONFLICT",
            message=f"Cannot cancel a slot currently in status {slot.status}.",
        )
    booked_student_id = slot.booked_by_student_id if slot.status == "BOOKED" else None
    slot.status = "CANCELLED_BY_FACULTY"
    slot.cancel_reason = reason
    if booked_student_id is not None:
        _add_slot_cancelled_notification(db, booked_student_id, slot, professor.full_name, reason)


def cancel_weekly_slot(
    db: Session,
    current_user: User,
    slot_id: int,
    payload: CancelSlotRequest,
    now_utc: datetime | None = None,
) -> SlotActionResponse:
    """Cancel a weekly slot as the booking student or owning professor."""
    reference_utc = _resolve_utc_now(now_utc)
    slot = _lock_slot(db, slot_id)
    if current_user.role == "STUDENT":
        _cancel_as_student(db, slot, current_user, payload.reason)
    elif current_user.role == "PROFESSOR":
        _cancel_as_professor(db, slot, current_user, payload.reason)
    else:
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="Only the booking student or owning professor can cancel a slot.",
        )
    db.commit()
    db.refresh(slot)
    return _build_slot_action_response(db, slot, current_user, reference_utc)
