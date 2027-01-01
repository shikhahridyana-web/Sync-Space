"""Deterministic, idempotent demo seed script for SyncSpace.

All accounts, IDs, timetables, and queue entries below are 100% fictional sample data
matching docs/APP_FLOW.md Section 3. Safe to run repeatedly without creating duplicates.
"""

import json
from datetime import datetime, time, timedelta, timezone, tzinfo
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from core.config import settings
from core.security import hash_password
from database import SessionLocal, init_db
from models import (
    DepartmentSettings,
    Notification,
    QueueEntry,
    StatusOverride,
    Timetable,
    User,
    WeeklySlot,
)

DEMO_PASSWORD = "demo1234"
DEFAULT_DEPARTMENT = "Computer Science & Engineering"
ACTIVE_QUEUE_STATUSES = ("WAITING", "CALLED", "ON_THE_WAY", "IN_MEETING", "PAUSED")


def _get_campus_tz() -> tzinfo:
    """Resolve campus timezone with a Windows-safe UTC+05:30 fallback for Asia/Kolkata."""
    try:
        return ZoneInfo(settings.CAMPUS_TIMEZONE)
    except ZoneInfoNotFoundError:
        if settings.CAMPUS_TIMEZONE == "Asia/Kolkata":
            return timezone(timedelta(hours=5, minutes=30))
        return timezone.utc


def _student_specs(now_utc: datetime) -> list[dict]:
    """Return fictional demo student specs (approved and temporarily restricted)."""
    return [
        {
            "full_name": "Aarav Mehta",
            "email": "student@syncspace.demo",
            "role": "STUDENT",
            "roll_or_faculty_id": "25CS1042",
            "academic_year": "2nd Year",
            "avatar_initials": "AM",
            "approval_status": "APPROVED",
        },
        {
            "full_name": "Riya Singh",
            "email": "riya@syncspace.demo",
            "role": "STUDENT",
            "roll_or_faculty_id": "25CS1088",
            "academic_year": "2nd Year",
            "avatar_initials": "RS",
            "approval_status": "APPROVED",
        },
        {
            "full_name": "Kabir Verma",
            "email": "restricted@syncspace.demo",
            "role": "STUDENT",
            "roll_or_faculty_id": "25CS1099",
            "academic_year": "3rd Year",
            "avatar_initials": "KV",
            "approval_status": "APPROVED",
            "consecutive_misses": 3,
            "banned_until": now_utc + timedelta(hours=24),
            "ban_reason": "Repeated join/cancel queue spam",
        },
    ]


def _faculty_specs() -> list[dict]:
    """Return fictional approved and pending faculty specs from docs/APP_FLOW.md."""
    rows = [
        ("Dr. Vikram Rao", "prof@syncspace.demo", "FAC-CSE-01", "Associate Professor", "AB1-312", "VR", "APPROVED", "OPEN"),
        ("Prof. Ananya Sen", "sen@syncspace.demo", "FAC-CSE-02", "Assistant Professor", "AB1-208", "AS", "APPROVED", "OPEN"),
        ("Dr. Rajesh Iyer", "iyer@syncspace.demo", "FAC-CSE-03", "Professor", "AB2-105", "RI", "APPROVED", "CLOSING_SOON"),
        ("Prof. Meera Nair", "nair@syncspace.demo", "FAC-CSE-04", "Assistant Professor", "AB1-410", "MN", "APPROVED", "OPEN"),
        ("Dr. Arjun Kapoor", "pending.prof@syncspace.demo", "FAC-CSE-05", "Assistant Professor", "AB2-304", "AK", "PENDING", "CLOSED"),
    ]
    return [
        {
            "full_name": name,
            "email": email,
            "role": "PROFESSOR",
            "roll_or_faculty_id": fac_id,
            "designation": designation,
            "cabin_number": cabin,
            "avatar_initials": initials,
            "approval_status": approval_status,
            "queue_mode": queue_mode,
        }
        for name, email, fac_id, designation, cabin, initials, approval_status, queue_mode in rows
    ]


def _admin_specs() -> list[dict]:
    """Return fictional department admin spec."""
    return [
        {
            "full_name": "Sunita Kulkarni",
            "email": "admin@syncspace.demo",
            "role": "ADMIN",
            "roll_or_faculty_id": "ADM-CSE-01",
            "designation": "Head of Department",
            "cabin_number": "AB1-101",
            "avatar_initials": "SK",
            "approval_status": "APPROVED",
        },
    ]


def _user_specs(now_utc: datetime) -> list[dict]:
    """Return all fictional demo users matching docs/APP_FLOW.md Section 3."""
    return [*_student_specs(now_utc), *_faculty_specs(), *_admin_specs()]


def seed_department_settings(db: Session) -> None:
    """Create the default CSE department settings row if missing."""
    existing = db.execute(
        select(DepartmentSettings).where(DepartmentSettings.department == DEFAULT_DEPARTMENT)
    ).scalar_one_or_none()
    if existing is not None:
        return
    db.add(DepartmentSettings(department=DEFAULT_DEPARTMENT))
    db.flush()


def seed_users(db: Session, now_utc: datetime) -> dict[str, User]:
    """Upsert fictional demo users idempotently keyed by email."""
    users_by_email: dict[str, User] = {}
    for spec in _user_specs(now_utc):
        # Why: Lookup-by-email keeps repeated seed runs idempotent and preserves existing IDs.
        existing = db.execute(select(User).where(User.email == spec["email"])).scalar_one_or_none()
        if existing is not None:
            users_by_email[spec["email"]] = existing
            continue
        user = User(
            password_hash=hash_password(DEMO_PASSWORD),
            department=DEFAULT_DEPARTMENT,
            profile_completed=True,
            **spec,
        )
        db.add(user)
        db.flush()
        users_by_email[spec["email"]] = user
    return users_by_email


def _ensure_timetable_block(db: Session, prof_id: int, block: dict) -> None:
    existing = db.execute(
        select(Timetable).where(
            Timetable.prof_id == prof_id,
            Timetable.day_of_week == block["day_of_week"],
            Timetable.start_time == block["start_time"],
            Timetable.end_time == block["end_time"],
        )
    ).scalar_one_or_none()
    if existing is not None:
        return
    db.add(Timetable(prof_id=prof_id, **block))


def _timetable_specs(today_weekday: int) -> list[tuple[str, dict]]:
    """Return `(prof_email, block_dict)` pairs for demo lectures, labs, and office hours."""
    # Wide daytime office hours today ensure Dr. Rao is FREE for live demos at any hour.
    rows = [
        ("prof@syncspace.demo", 0, time(8, 30), time(18, 0), "OFFICE_HOURS", "Open Office Hours (Demo)", "AB1-312"),
        ("prof@syncspace.demo", 1, time(10, 0), time(11, 0), "LECTURE", "Algorithms (CSE2004)", "Room 402"),
        ("prof@syncspace.demo", 1, time(14, 0), time(16, 0), "OFFICE_HOURS", "Project Advising", "AB1-312"),
        ("prof@syncspace.demo", 2, time(14, 0), time(16, 0), "LAB", "Algorithms Lab", "Lab 2B"),
        ("sen@syncspace.demo", 0, time(10, 0), time(11, 0), "OFFICE_HOURS", "OS Doubt Clearing", "AB1-208"),
        ("sen@syncspace.demo", 1, time(11, 0), time(12, 0), "OFFICE_HOURS", "Operating Systems Office Hours", "AB1-208"),
        ("sen@syncspace.demo", 1, time(15, 0), time(16, 0), "LECTURE", "Operating Systems (CSE3001)", "Room 305"),
        ("iyer@syncspace.demo", 0, time(9, 0), time(12, 0), "OFFICE_HOURS", "DBMS Clinic", "AB2-105"),
        ("iyer@syncspace.demo", 2, time(10, 0), time(11, 30), "LECTURE", "Database Internals (CSE3012)", "Room 201"),
        ("nair@syncspace.demo", 0, time(11, 0), time(13, 0), "LAB", "Computer Networks Lab", "Lab 4A"),
        ("nair@syncspace.demo", 2, time(15, 0), time(17, 0), "OFFICE_HOURS", "Networks Office Hours", "AB1-410"),
        ("pending.prof@syncspace.demo", 3, time(14, 0), time(15, 0), "OFFICE_HOURS", "AI Seminar Advising", "AB2-304"),
    ]
    return [
        (
            email,
            {
                "day_of_week": (today_weekday + offset) % 7,
                "start_time": start_t,
                "end_time": end_t,
                "block_type": block_type,
                "title": title,
                "room": room,
            },
        )
        for email, offset, start_t, end_t, block_type, title, room in rows
    ]


def seed_timetables(db: Session, users: dict[str, User], today_weekday: int) -> None:
    """Seed realistic recurring classes, labs, and wide demo office hours for today."""
    for email, block in _timetable_specs(today_weekday):
        _ensure_timetable_block(db, users[email].id, block)
    db.flush()


def _ensure_weekly_slot(
    db: Session,
    prof_id: int,
    slot_date,
    start_t: time,
    end_t: time,
    booking: dict | None = None,
) -> None:
    # Why: Match UNIQUE(prof_id, slot_date, start_time) so re-seeding never crashes or duplicates.
    existing = db.execute(
        select(WeeklySlot).where(
            WeeklySlot.prof_id == prof_id,
            WeeklySlot.slot_date == slot_date,
            WeeklySlot.start_time == start_t,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return

    slot_kwargs = {
        "prof_id": prof_id,
        "slot_date": slot_date,
        "start_time": start_t,
        "end_time": end_t,
        "status": "OPEN",
    }
    if booking:
        slot_kwargs.update(booking)
    db.add(WeeklySlot(**slot_kwargs))


def _open_slot_rows(campus_today) -> list[tuple[str, object, time, time]]:
    """Return open upcoming slot descriptors across demo faculty."""
    tomorrow = campus_today + timedelta(days=1)
    day_two = campus_today + timedelta(days=2)
    day_three = campus_today + timedelta(days=3)
    return [
        ("sen@syncspace.demo", tomorrow, time(11, 30), time(12, 0)),
        ("sen@syncspace.demo", tomorrow, time(15, 0), time(15, 30)),
        ("sen@syncspace.demo", day_two, time(11, 0), time(11, 30)),
        ("sen@syncspace.demo", day_two, time(15, 30), time(16, 0)),
        ("prof@syncspace.demo", tomorrow, time(10, 0), time(10, 30)),
        ("prof@syncspace.demo", tomorrow, time(10, 30), time(11, 0)),
        ("prof@syncspace.demo", day_two, time(16, 0), time(16, 30)),
        ("iyer@syncspace.demo", day_two, time(14, 0), time(14, 30)),
        ("iyer@syncspace.demo", day_three, time(14, 30), time(15, 0)),
        ("nair@syncspace.demo", day_two, time(15, 0), time(15, 30)),
        ("nair@syncspace.demo", day_three, time(16, 0), time(16, 30)),
    ]


def seed_weekly_slots(db: Session, users: dict[str, User], campus_today, now_utc: datetime) -> None:
    """Seed open upcoming weekly slots plus 1 sample booked slot for Aarav Mehta."""
    aarav = users["student@syncspace.demo"]
    sen_id = users["sen@syncspace.demo"].id
    tomorrow = campus_today + timedelta(days=1)

    _ensure_weekly_slot(
        db,
        sen_id,
        tomorrow,
        time(11, 0),
        time(11, 30),
        booking={
            "status": "BOOKED",
            "booked_by_student_id": aarav.id,
            "purpose": "DOUBT",
            "purpose_note": "Page replacement thrashing example",
            "group_size": 1,
            "booked_at": now_utc,
        },
    )
    for email, slot_date, start_t, end_t in _open_slot_rows(campus_today):
        _ensure_weekly_slot(db, users[email].id, slot_date, start_t, end_t)
    db.flush()


def seed_status_overrides(db: Session, users: dict[str, User], now_utc: datetime) -> None:
    """Give Prof. Meera Nair one active 30-minute timed BUSY override if none is active."""
    nair = users["nair@syncspace.demo"]
    existing = db.execute(
        select(StatusOverride).where(
            StatusOverride.prof_id == nair.id,
            StatusOverride.is_active.is_(True),
            StatusOverride.expires_at > now_utc,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return

    db.add(
        StatusOverride(
            prof_id=nair.id,
            status="BUSY",
            expiry_rule="30_MINS",
            reason="Department thesis defense panel",
            set_by_user_id=nair.id,
            set_by_role="PROFESSOR",
            is_active=True,
            expires_at=now_utc + timedelta(minutes=30),
        )
    )
    db.flush()


def _ensure_student_queue_entry(db: Session, prof: User, student: User, spec: dict) -> None:
    # Why: Matches partial unique index uq_active_student_prof_queue for idempotency.
    existing = db.execute(
        select(QueueEntry).where(
            QueueEntry.prof_id == prof.id,
            QueueEntry.student_id == student.id,
            QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
        )
    ).scalar_one_or_none()
    if existing is not None:
        return
    db.add(
        QueueEntry(
            prof_id=prof.id,
            student_id=student.id,
            is_walkin=False,
            status="WAITING",
            **spec,
        )
    )


def _ensure_walkin_queue_entry(db: Session, prof: User) -> None:
    existing_walkin = db.execute(
        select(QueueEntry).where(
            QueueEntry.prof_id == prof.id,
            QueueEntry.is_walkin.is_(True),
            QueueEntry.walkin_name == "Devika Rao",
            QueueEntry.walkin_roll == "25CS1104",
            QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
        )
    ).scalar_one_or_none()
    if existing_walkin is not None:
        return
    db.add(
        QueueEntry(
            prof_id=prof.id,
            student_id=None,
            is_walkin=True,
            walkin_name="Devika Rao",
            walkin_roll="25CS1104",
            purpose="SIGNATURE",
            purpose_note="Internship NOC signature",
            group_size=1,
            teammates_json="[]",
            status="WAITING",
            position=3,
            priority_note="Walk-in added by faculty",
        )
    )


def seed_queue_entries(db: Session, users: dict[str, User]) -> None:
    """Seed 2 active student waiting entries plus 1 walk-in guest on Dr. Vikram Rao."""
    rao = users["prof@syncspace.demo"]
    student_entries = [
        (
            users["riya@syncspace.demo"],
            {
                "purpose": "DOUBT",
                "purpose_note": "Dijkstra edge-case clarification",
                "group_size": 1,
                "teammates_json": "[]",
                "position": 1,
            },
        ),
        (
            users["student@syncspace.demo"],
            {
                "purpose": "PROJECT_REVIEW",
                "purpose_note": "Schema and API contract walkthrough",
                "group_size": 2,
                "teammates_json": json.dumps(["Riya Singh (25CS1088)"]),
                "position": 2,
            },
        ),
    ]
    for student, spec in student_entries:
        _ensure_student_queue_entry(db, rao, student, spec)
    _ensure_walkin_queue_entry(db, rao)
    db.flush()


def seed_notifications(db: Session, users: dict[str, User]) -> None:
    """Create 1 sample unread notification for Aarav Mehta so /api/auth/me shows a count."""
    aarav = users["student@syncspace.demo"]
    title = "Queue ticket confirmed — Dr. Vikram Rao"
    existing = db.execute(
        select(Notification).where(
            Notification.user_id == aarav.id,
            Notification.notif_type == "GENERAL",
            Notification.title == title,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return

    db.add(
        Notification(
            user_id=aarav.id,
            notif_type="GENERAL",
            title=title,
            body="You are #2 in queue at Cabin AB1-312. Keep SyncSpace open for call-in alerts.",
            payload_json=json.dumps({"cabin_number": "AB1-312"}),
            is_read=False,
        )
    )
    db.flush()


def _print_counts(db: Session) -> None:
    tables = [
        ("users", User),
        ("department_settings", DepartmentSettings),
        ("timetables", Timetable),
        ("weekly_slots", WeeklySlot),
        ("status_overrides", StatusOverride),
        ("queue_entries", QueueEntry),
        ("notifications", Notification),
    ]
    counts = {name: int(db.execute(select(func.count(model.id))).scalar_one()) for name, model in tables}
    print("Seed complete. Current row counts:", json.dumps(counts, sort_keys=True))


def seed_demo_data(db: Session) -> dict[str, User]:
    """Run all idempotent seed steps on the caller's session without closing it."""
    # Why: Leave commit control to callers so CLI seeding and atomic demo resets share one helper.
    now_utc = datetime.now(timezone.utc)
    campus_today = now_utc.astimezone(_get_campus_tz()).date()
    seed_department_settings(db)
    users = seed_users(db, now_utc)
    seed_timetables(db, users, campus_today.weekday())
    seed_weekly_slots(db, users, campus_today, now_utc)
    seed_status_overrides(db, users, now_utc)
    seed_queue_entries(db, users)
    seed_notifications(db, users)
    return users


def seed_database(db: Session) -> dict[str, User]:
    """Backward-compatible alias delegating to `seed_demo_data`."""
    return seed_demo_data(db)


def main() -> None:
    """Initialize schema and seed fictional demo data idempotently."""
    init_db()
    with SessionLocal() as db:
        seed_demo_data(db)
        db.commit()
        _print_counts(db)


if __name__ == "__main__":
    main()
