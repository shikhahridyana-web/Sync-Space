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


def _user_specs(now_utc: datetime) -> list[dict]:
    """Return fictional demo users matching docs/APP_FLOW.md Section 3."""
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
        {
            "full_name": "Dr. Vikram Rao",
            "email": "prof@syncspace.demo",
            "role": "PROFESSOR",
            "roll_or_faculty_id": "FAC-CSE-01",
            "designation": "Associate Professor",
            "cabin_number": "AB1-312",
            "avatar_initials": "VR",
            "approval_status": "APPROVED",
            "queue_mode": "OPEN",
        },
        {
            "full_name": "Prof. Ananya Sen",
            "email": "sen@syncspace.demo",
            "role": "PROFESSOR",
            "roll_or_faculty_id": "FAC-CSE-02",
            "designation": "Assistant Professor",
            "cabin_number": "AB1-208",
            "avatar_initials": "AS",
            "approval_status": "APPROVED",
            "queue_mode": "OPEN",
        },
        {
            "full_name": "Dr. Rajesh Iyer",
            "email": "iyer@syncspace.demo",
            "role": "PROFESSOR",
            "roll_or_faculty_id": "FAC-CSE-03",
            "designation": "Professor",
            "cabin_number": "AB2-105",
            "avatar_initials": "RI",
            "approval_status": "APPROVED",
            "queue_mode": "CLOSING_SOON",
        },
        {
            "full_name": "Prof. Meera Nair",
            "email": "nair@syncspace.demo",
            "role": "PROFESSOR",
            "roll_or_faculty_id": "FAC-CSE-04",
            "designation": "Assistant Professor",
            "cabin_number": "AB1-410",
            "avatar_initials": "MN",
            "approval_status": "APPROVED",
            "queue_mode": "OPEN",
        },
        {
            "full_name": "Dr. Arjun Kapoor",
            "email": "pending.prof@syncspace.demo",
            "role": "PROFESSOR",
            "roll_or_faculty_id": "FAC-CSE-05",
            "designation": "Assistant Professor",
            "cabin_number": "AB2-304",
            "avatar_initials": "AK",
            "approval_status": "PENDING",
            "queue_mode": "CLOSED",
        },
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


def seed_timetables(db: Session, users: dict[str, User], today_weekday: int) -> None:
    """Seed realistic recurring classes, labs, and wide demo office hours for today."""
    rao_id = users["prof@syncspace.demo"].id
    sen_id = users["sen@syncspace.demo"].id
    iyer_id = users["iyer@syncspace.demo"].id
    nair_id = users["nair@syncspace.demo"].id
    kapoor_id = users["pending.prof@syncspace.demo"].id

    # Wide daytime office hours today ensure Dr. Rao is FREE for live demos at any hour.
    _ensure_timetable_block(
        db,
        rao_id,
        {
            "day_of_week": today_weekday,
            "start_time": time(8, 30),
            "end_time": time(18, 0),
            "block_type": "OFFICE_HOURS",
            "title": "Open Office Hours (Demo)",
            "room": "AB1-312",
        },
    )

    recurring_blocks: list[tuple[int, list[dict]]] = [
        (
            rao_id,
            [
                {"day_of_week": (today_weekday + 1) % 7, "start_time": time(10, 0), "end_time": time(11, 0), "block_type": "LECTURE", "title": "Algorithms (CSE2004)", "room": "Room 402"},
                {"day_of_week": (today_weekday + 1) % 7, "start_time": time(14, 0), "end_time": time(16, 0), "block_type": "OFFICE_HOURS", "title": "Project Advising", "room": "AB1-312"},
                {"day_of_week": (today_weekday + 2) % 7, "start_time": time(14, 0), "end_time": time(16, 0), "block_type": "LAB", "title": "Algorithms Lab", "room": "Lab 2B"},
            ],
        ),
        (
            sen_id,
            [
                {"day_of_week": today_weekday, "start_time": time(10, 0), "end_time": time(11, 0), "block_type": "OFFICE_HOURS", "title": "OS Doubt Clearing", "room": "AB1-208"},
                {"day_of_week": (today_weekday + 1) % 7, "start_time": time(11, 0), "end_time": time(12, 0), "block_type": "OFFICE_HOURS", "title": "Operating Systems Office Hours", "room": "AB1-208"},
                {"day_of_week": (today_weekday + 1) % 7, "start_time": time(15, 0), "end_time": time(16, 0), "block_type": "LECTURE", "title": "Operating Systems (CSE3001)", "room": "Room 305"},
            ],
        ),
        (
            iyer_id,
            [
                {"day_of_week": today_weekday, "start_time": time(9, 0), "end_time": time(12, 0), "block_type": "OFFICE_HOURS", "title": "DBMS Clinic", "room": "AB2-105"},
                {"day_of_week": (today_weekday + 2) % 7, "start_time": time(10, 0), "end_time": time(11, 30), "block_type": "LECTURE", "title": "Database Internals (CSE3012)", "room": "Room 201"},
            ],
        ),
        (
            nair_id,
            [
                {"day_of_week": today_weekday, "start_time": time(11, 0), "end_time": time(13, 0), "block_type": "LAB", "title": "Computer Networks Lab", "room": "Lab 4A"},
                {"day_of_week": (today_weekday + 2) % 7, "start_time": time(15, 0), "end_time": time(17, 0), "block_type": "OFFICE_HOURS", "title": "Networks Office Hours", "room": "AB1-410"},
            ],
        ),
        (
            kapoor_id,
            [
                {"day_of_week": (today_weekday + 3) % 7, "start_time": time(14, 0), "end_time": time(15, 0), "block_type": "OFFICE_HOURS", "title": "AI Seminar Advising", "room": "AB2-304"},
            ],
        ),
    ]
    for prof_id, blocks in recurring_blocks:
        for block in blocks:
            _ensure_timetable_block(db, prof_id, block)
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


def seed_weekly_slots(db: Session, users: dict[str, User], campus_today, now_utc: datetime) -> None:
    """Seed open upcoming weekly slots plus 1 sample booked slot for Aarav Mehta."""
    aarav = users["student@syncspace.demo"]
    rao_id = users["prof@syncspace.demo"].id
    sen_id = users["sen@syncspace.demo"].id
    iyer_id = users["iyer@syncspace.demo"].id
    nair_id = users["nair@syncspace.demo"].id

    tomorrow = campus_today + timedelta(days=1)
    day_two = campus_today + timedelta(days=2)
    day_three = campus_today + timedelta(days=3)

    # Prof. Ananya Sen: 1 booked slot (Aarav) + 4 open slots for double-booking demos.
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
    for slot_date, start_t, end_t in [
        (tomorrow, time(11, 30), time(12, 0)),
        (tomorrow, time(15, 0), time(15, 30)),
        (day_two, time(11, 0), time(11, 30)),
        (day_two, time(15, 30), time(16, 0)),
    ]:
        _ensure_weekly_slot(db, sen_id, slot_date, start_t, end_t)

    for slot_date, start_t, end_t in [
        (tomorrow, time(10, 0), time(10, 30)),
        (tomorrow, time(10, 30), time(11, 0)),
        (day_two, time(16, 0), time(16, 30)),
    ]:
        _ensure_weekly_slot(db, rao_id, slot_date, start_t, end_t)

    for prof_id, slot_date, start_t, end_t in [
        (iyer_id, day_two, time(14, 0), time(14, 30)),
        (iyer_id, day_three, time(14, 30), time(15, 0)),
        (nair_id, day_two, time(15, 0), time(15, 30)),
        (nair_id, day_three, time(16, 0), time(16, 30)),
    ]:
        _ensure_weekly_slot(db, prof_id, slot_date, start_t, end_t)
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


def seed_queue_entries(db: Session, users: dict[str, User]) -> None:
    """Seed 2 active student waiting entries plus 1 walk-in guest on Dr. Vikram Rao."""
    rao = users["prof@syncspace.demo"]
    riya = users["riya@syncspace.demo"]
    aarav = users["student@syncspace.demo"]

    student_entries = [
        {
            "student": riya,
            "purpose": "DOUBT",
            "purpose_note": "Dijkstra edge-case clarification",
            "group_size": 1,
            "teammates_json": "[]",
            "position": 1,
        },
        {
            "student": aarav,
            "purpose": "PROJECT_REVIEW",
            "purpose_note": "Schema and API contract walkthrough",
            "group_size": 2,
            "teammates_json": json.dumps(["Riya Singh (25CS1088)"]),
            "position": 2,
        },
    ]

    for item in student_entries:
        # Why: Matches partial unique index uq_active_student_prof_queue for idempotency.
        existing = db.execute(
            select(QueueEntry).where(
                QueueEntry.prof_id == rao.id,
                QueueEntry.student_id == item["student"].id,
                QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
            )
        ).scalar_one_or_none()
        if existing is not None:
            continue
        db.add(
            QueueEntry(
                prof_id=rao.id,
                student_id=item["student"].id,
                is_walkin=False,
                purpose=item["purpose"],
                purpose_note=item["purpose_note"],
                group_size=item["group_size"],
                teammates_json=item["teammates_json"],
                status="WAITING",
                position=item["position"],
            )
        )

    existing_walkin = db.execute(
        select(QueueEntry).where(
            QueueEntry.prof_id == rao.id,
            QueueEntry.is_walkin.is_(True),
            QueueEntry.walkin_name == "Devika Rao",
            QueueEntry.walkin_roll == "25CS1104",
            QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
        )
    ).scalar_one_or_none()
    if existing_walkin is None:
        db.add(
            QueueEntry(
                prof_id=rao.id,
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


def seed_database(db: Session) -> dict[str, User]:
    """Run all idempotent seed steps inside the caller's session."""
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


def main() -> None:
    """Initialize schema and seed fictional demo data idempotently."""
    init_db()
    with SessionLocal() as db:
        seed_database(db)
        db.commit()
        _print_counts(db)


if __name__ == "__main__":
    main()
