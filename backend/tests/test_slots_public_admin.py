from datetime import datetime, time, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401
from core.errors import SyncSpaceError
from core.security import hash_password
from database import Base, get_db
from main import create_app
from models import AdminLog, Notification, QueueEntry, StatusOverride, Timetable, User, WeeklySlot
from schemas.admin import AdminLeaveRequest
from schemas.slot import BookSlotRequest
from seed import seed_database
from services.admin_service import mark_faculty_on_leave
from services.housekeeping_service import ensure_utc, get_campus_tz
from services.slot_service import book_weekly_slot
from services.status_service import build_public_cabin_status

IST = timezone(timedelta(hours=5, minutes=30))

EXPECTED_SLOT_KEYS = {
    "id",
    "prof_id",
    "professor_name",
    "professor_cabin",
    "slot_date",
    "start_time",
    "end_time",
    "status",
    "is_booked_by_me",
    "has_my_conflict",
    "conflict_details",
    "booked_student_name",
    "purpose",
    "group_size",
}

EXPECTED_PUBLIC_CABIN_KEYS = {
    "prof_id",
    "full_name",
    "designation",
    "department",
    "cabin_number",
    "live_status",
    "status_subtitle",
    "waiting_count",
    "estimated_wait_mins",
    "next_free_estimate",
    "campus_hours_label",
    "is_after_hours",
    "privacy_note",
    "server_time_utc",
}


def _ist_to_utc(year: int, month: int, day: int, hour: int, minute: int) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=IST).astimezone(timezone.utc)


@pytest.fixture()
def test_env():
    """Spin up an isolated in-memory SQLite DB seeded with fictional demo accounts."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    app = create_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestingSession() as session:
        seed_database(session)
        session.commit()

    yield TestClient(app), TestingSession
    app.dependency_overrides.clear()
    engine.dispose()


def _auth_headers(client: TestClient, email: str, password: str = "demo1234") -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _user_id_by_email(session, email: str) -> int:
    return session.execute(select(User.id).where(User.email == email)).scalar_one()


def _create_slot(session, prof_id: int, slot_date, start_t: time, end_t: time) -> int:
    slot = WeeklySlot(
        prof_id=prof_id,
        slot_date=slot_date,
        start_time=start_t,
        end_time=end_t,
        status="OPEN",
    )
    session.add(slot)
    session.commit()
    return slot.id


def test_atomic_slot_booking_double_book_and_self_overlap(test_env) -> None:
    """Verify booking success, 409 SLOT_TAKEN double-book, and 409 SLOT_OVERLAP self-overlap."""
    client, TestingSession = test_env
    campus_today = datetime.now(timezone.utc).astimezone(get_campus_tz()).date()
    target_date = campus_today + timedelta(days=4)

    with TestingSession() as session:
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        sen_id = _user_id_by_email(session, "sen@syncspace.demo")
        slot_rao = _create_slot(session, rao_id, target_date, time(10, 0), time(10, 30))
        slot_sen_overlap = _create_slot(session, sen_id, target_date, time(10, 15), time(10, 45))

    aarav_h = _auth_headers(client, "student@syncspace.demo")
    riya_h = _auth_headers(client, "riya@syncspace.demo")

    booked = client.post(
        f"/api/slots/{slot_rao}/book",
        json={
            "purpose": "PROJECT_REVIEW",
            "purpose_note": "Sprint 4 walkthrough",
            "group_size": 2,
            "teammates": ["Riya Singh (25CS1088)"],
        },
        headers=aarav_h,
    )
    assert booked.status_code == 200
    body = booked.json()
    assert body["server_time_utc"].endswith("Z")
    assert body["slot"]["status"] == "BOOKED"
    assert body["slot"]["is_booked_by_me"] is True
    assert body["slot"]["booked_student_name"] == "Aarav Mehta"

    # Second student attempting the exact same slot hits 409 SLOT_TAKEN.
    conflict = client.post(
        f"/api/slots/{slot_rao}/book",
        json={"purpose": "DOUBT"},
        headers=riya_h,
    )
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "SLOT_TAKEN"

    # Other student listing Dr. Rao's slots sees privacy-masked details (no Aarav name/purpose).
    listing_riya = client.get(
        f"/api/slots/faculty/{rao_id}?from_date={target_date.isoformat()}&days=1",
        headers=riya_h,
    )
    assert listing_riya.status_code == 200
    rao_slot_view = listing_riya.json()["slots"][0]
    assert set(rao_slot_view.keys()) == EXPECTED_SLOT_KEYS
    assert rao_slot_view["booked_student_name"] is None
    assert rao_slot_view["purpose"] is None

    # Aarav listing Prof. Sen's overlapping slot sees has_my_conflict=True and booking returns 409 SLOT_OVERLAP.
    listing_sen = client.get(
        f"/api/slots/faculty/{sen_id}?from_date={target_date.isoformat()}&days=1",
        headers=aarav_h,
    )
    assert listing_sen.status_code == 200
    sen_slot_view = listing_sen.json()["slots"][0]
    assert sen_slot_view["has_my_conflict"] is True
    assert "Dr. Vikram Rao" in sen_slot_view["conflict_details"]

    overlap = client.post(
        f"/api/slots/{slot_sen_overlap}/book",
        json={"purpose": "DOUBT"},
        headers=aarav_h,
    )
    assert overlap.status_code == 409
    assert overlap.json()["code"] == "SLOT_OVERLAP"
    assert overlap.json()["details"]["conflicting_slot_id"] == slot_rao

    # GET /api/slots/mine returns Aarav's booking with cancel_reason key.
    mine = client.get("/api/slots/mine", headers=aarav_h)
    assert mine.status_code == 200
    assert any(row["id"] == slot_rao and "cancel_reason" in row for row in mine.json()["bookings"])


def test_slot_booking_integrity_error_maps_to_409(test_env, monkeypatch) -> None:
    """Simulated DB IntegrityError on commit converts cleanly into 409 SLOT_TAKEN."""
    _, TestingSession = test_env
    campus_today = datetime.now(timezone.utc).astimezone(get_campus_tz()).date()
    with TestingSession() as session:
        prof_id = _user_id_by_email(session, "prof@syncspace.demo")
        student = session.execute(select(User).where(User.email == "riya@syncspace.demo")).scalar_one()
        slot_id = _create_slot(session, prof_id, campus_today + timedelta(days=5), time(9, 0), time(9, 30))

        def fail_integrity():
            raise IntegrityError("UPDATE", {}, Exception("UNIQUE constraint failed"))

        monkeypatch.setattr(session, "commit", fail_integrity)
        with pytest.raises(SyncSpaceError) as exc:
            book_weekly_slot(session, student, slot_id, BookSlotRequest(purpose="SIGNATURE"))
        assert exc.value.status_code == 409
        assert exc.value.code == "SLOT_TAKEN"


def test_slot_cancel_by_student_and_professor(test_env) -> None:
    """Student cancels with CANCELLED_BY_STUDENT; professor cancels with CANCELLED_BY_FACULTY."""
    client, TestingSession = test_env
    campus_today = datetime.now(timezone.utc).astimezone(get_campus_tz()).date()
    with TestingSession() as session:
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        s1 = _create_slot(session, rao_id, campus_today + timedelta(days=4), time(12, 0), time(12, 30))
        s2 = _create_slot(session, rao_id, campus_today + timedelta(days=4), time(13, 0), time(13, 30))

    aarav_h = _auth_headers(client, "student@syncspace.demo")
    prof_h = _auth_headers(client, "prof@syncspace.demo")

    assert client.post(f"/api/slots/{s1}/book", json={"purpose": "DOUBT"}, headers=aarav_h).status_code == 200
    assert client.post(f"/api/slots/{s2}/book", json={"purpose": "SIGNATURE"}, headers=aarav_h).status_code == 200

    c_stud = client.post(f"/api/slots/{s1}/cancel", json={"reason": "Lab clash"}, headers=aarav_h)
    assert c_stud.status_code == 200
    assert c_stud.json()["slot"]["status"] == "CANCELLED_BY_STUDENT"
    assert c_stud.json()["slot"]["cancel_reason"] == "Lab clash"

    c_prof = client.post(f"/api/slots/{s2}/cancel", json={"reason": "Faculty meeting"}, headers=prof_h)
    assert c_prof.status_code == 200
    assert c_prof.json()["slot"]["status"] == "CANCELLED_BY_FACULTY"
    assert c_prof.json()["slot"]["cancel_reason"] == "Faculty meeting"

    with TestingSession() as session:
        aarav_id = _user_id_by_email(session, "student@syncspace.demo")
        notifs = session.execute(
            select(Notification).where(
                Notification.user_id.in_([rao_id, aarav_id]),
                Notification.notif_type == "SLOT_CANCELLED",
            )
        ).scalars().all()
        assert len(notifs) == 2


def test_public_cabin_qr_unauthenticated_and_after_hours_privacy(test_env) -> None:
    """GET /api/public/cabin/{prof_id} needs no auth, leaks no private data, and masks after hours."""
    client, TestingSession = test_env
    with TestingSession() as session:
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        pending_id = _user_id_by_email(session, "pending.prof@syncspace.demo")

    resp = client.get(f"/api/public/cabin/{rao_id}")
    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == EXPECTED_PUBLIC_CABIN_KEYS
    assert body["server_time_utc"].endswith("Z")
    assert body["full_name"] == "Dr. Vikram Rao"
    assert "Aarav" not in resp.text and "Riya" not in resp.text and "25CS" not in resp.text
    assert "prof@syncspace.demo" not in resp.text

    # Pending professors are not exposed publicly.
    assert client.get(f"/api/public/cabin/{pending_id}").status_code == 404

    with TestingSession() as session:
        after_hours = _ist_to_utc(2026, 12, 29, 21, 30)
        masked = build_public_cabin_status(session, rao_id, now_utc=after_hours)
        assert masked.is_after_hours is True
        assert masked.live_status == "OFFLINE"
        assert masked.waiting_count == 0
        assert masked.estimated_wait_mins == 0

        # MINIMAL detail level hides granular wait minutes during campus hours.
        prof = session.get(User, rao_id)
        prof.door_qr_detail_level = "MINIMAL"
        session.commit()
        during_hours = _ist_to_utc(2026, 12, 29, 11, 0)
        minimal = build_public_cabin_status(session, rao_id, now_utc=during_hours)
        assert minimal.is_after_hours is False
        assert minimal.estimated_wait_mins == 0


def test_admin_role_guard_rejects_student_and_professor(test_env) -> None:
    """Every admin endpoint returns 401 without token and 403 ROLE_FORBIDDEN for non-admins."""
    client, TestingSession = test_env
    with TestingSession() as session:
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        aarav_id = _user_id_by_email(session, "student@syncspace.demo")

    assert client.get("/api/admin/overview").status_code == 401
    stud_h = _auth_headers(client, "student@syncspace.demo")
    prof_h = _auth_headers(client, "prof@syncspace.demo")

    checks = [
        ("GET", "/api/admin/overview", None),
        ("POST", f"/api/admin/faculty/{rao_id}/approve", None),
        ("POST", f"/api/admin/faculty/{rao_id}/reject", None),
        ("POST", f"/api/admin/faculty/{rao_id}/leave", {"reason": "Sick"}),
        ("POST", f"/api/admin/faculty/{rao_id}/reset-queue", {"reason": "Stuck"}),
        ("POST", "/api/admin/timetables/bulk", {"blocks": [], "validate_only": True}),
        ("GET", "/api/admin/flagged-students", None),
        ("POST", f"/api/admin/students/{aarav_id}/ban", {"duration_hours": 2, "reason": "Spam"}),
        ("POST", f"/api/admin/students/{aarav_id}/unban", None),
        ("GET", "/api/admin/settings", None),
        ("PATCH", "/api/admin/settings", {"max_active_queues_per_student": 2}),
    ]
    for method, path, payload in checks:
        for headers in (stud_h, prof_h):
            resp = client.request(method, path, json=payload, headers=headers)
            assert resp.status_code == 403
            assert resp.json()["code"] == "ROLE_FORBIDDEN"


def test_admin_approve_reject_and_overview(test_env) -> None:
    """Admin views overview and approves/rejects pending faculty with admin_logs entries."""
    client, TestingSession = test_env
    admin_h = _auth_headers(client, "admin@syncspace.demo")

    overview = client.get("/api/admin/overview", headers=admin_h)
    assert overview.status_code == 200
    pending = overview.json()["pending_faculty"]
    assert len(pending) == 1
    pending_id = pending[0]["id"]
    assert pending[0]["email"] == "pending.prof@syncspace.demo"

    approved = client.post(f"/api/admin/faculty/{pending_id}/approve", headers=admin_h)
    assert approved.status_code == 200
    assert approved.json()["professor"]["approval_status"] == "APPROVED"

    rejected = client.post(f"/api/admin/faculty/{pending_id}/reject", headers=admin_h)
    assert rejected.status_code == 200
    assert rejected.json()["professor"]["approval_status"] == "REJECTED"

    with TestingSession() as session:
        logs = session.execute(select(AdminLog.action_type)).scalars().all()
        assert "FACULTY_APPROVED" in logs
        assert "FACULTY_REJECTED" in logs


def test_admin_bulk_timetable_upload_validation_and_commit(test_env) -> None:
    """Detect faculty/room/batch conflicts without inserting; commit clean batch atomically."""
    client, TestingSession = test_env
    admin_h = _auth_headers(client, "admin@syncspace.demo")
    # Pick a weekday outside seed.py's offset range (0..3) so tests stay deterministic any day.
    free_weekday = (datetime.now(timezone.utc).astimezone(get_campus_tz()).weekday() + 5) % 7

    with TestingSession() as session:
        sen_id = _user_id_by_email(session, "sen@syncspace.demo")
        session.add(
            Timetable(
                prof_id=sen_id,
                day_of_week=free_weekday,
                start_time=time(9, 0),
                end_time=time(10, 0),
                block_type="LECTURE",
                title="Existing Lecture",
                room="LH-501",
            )
        )
        session.commit()

    bad_payload = {
        "blocks": [
            {
                "prof_email": "sen@syncspace.demo",
                "day_of_week": free_weekday,
                "start_time": "09:30:00",
                "end_time": "10:30:00",
                "block_type": "LAB",
                "title": "Overlaps Faculty",
                "room": "LH-502",
            },
            {
                "prof_email": "iyer@syncspace.demo",
                "day_of_week": free_weekday,
                "start_time": "09:30:00",
                "end_time": "10:30:00",
                "block_type": "LECTURE",
                "title": "Overlaps Room",
                "room": "lh-501",
            },
            {
                "prof_email": "missing@syncspace.demo",
                "day_of_week": free_weekday,
                "start_time": "11:00:00",
                "end_time": "12:00:00",
                "block_type": "LECTURE",
                "title": "No Such Prof",
                "room": "LH-503",
            },
        ],
        "validate_only": False,
    }
    conflict_resp = client.post("/api/admin/timetables/bulk", json=bad_payload, headers=admin_h)
    assert conflict_resp.status_code == 200
    reasons = {item["reason"] for item in conflict_resp.json()["conflicts"]}
    assert conflict_resp.json()["valid"] is False
    assert conflict_resp.json()["inserted_count"] == 0
    assert reasons == {"FACULTY_TIME_CONFLICT", "ROOM_TIME_CONFLICT", "PROFESSOR_NOT_FOUND"}

    clean_payload = {
        "blocks": [
            {
                "prof_email": "iyer@syncspace.demo",
                "day_of_week": free_weekday,
                "start_time": "14:00:00",
                "end_time": "15:00:00",
                "block_type": "OFFICE_HOURS",
                "title": "Advising Hour",
                "room": "AB2-105",
            },
            {
                "prof_email": "nair@syncspace.demo",
                "day_of_week": free_weekday,
                "start_time": "15:00:00",
                "end_time": "16:00:00",
                "block_type": "LECTURE",
                "title": "Network Security",
                "room": "LH-601",
            },
        ],
        "validate_only": False,
    }
    dry_run = client.post(
        "/api/admin/timetables/bulk",
        json={**clean_payload, "validate_only": True},
        headers=admin_h,
    )
    assert dry_run.status_code == 200
    assert dry_run.json()["valid"] is True
    assert dry_run.json()["inserted_count"] == 0

    inserted = client.post("/api/admin/timetables/bulk", json=clean_payload, headers=admin_h)
    assert inserted.status_code == 200
    assert inserted.json()["valid"] is True
    assert inserted.json()["inserted_count"] == 2

    with TestingSession() as session:
        log = session.execute(
            select(AdminLog).where(AdminLog.action_type == "BULK_TIMETABLE_UPLOAD")
        ).scalar_one()
        assert "2 timetable blocks" in log.details


def test_admin_emergency_leave_cancels_slots_drains_queue_and_logs(test_env) -> None:
    """Emergency ON_LEAVE creates override, cancels today's slots, drains queue, and logs."""
    _, TestingSession = test_env
    now_utc = _ist_to_utc(2026, 12, 30, 10, 0)
    campus_today = now_utc.astimezone(get_campus_tz()).date()

    with TestingSession() as session:
        admin = session.execute(select(User).where(User.email == "admin@syncspace.demo")).scalar_one()
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        aarav_id = _user_id_by_email(session, "student@syncspace.demo")

        booked_slot = WeeklySlot(
            prof_id=rao_id,
            slot_date=campus_today,
            start_time=time(16, 0),
            end_time=time(16, 30),
            status="BOOKED",
            booked_by_student_id=aarav_id,
            purpose="DOUBT",
        )
        open_slot = WeeklySlot(
            prof_id=rao_id,
            slot_date=campus_today,
            start_time=time(16, 30),
            end_time=time(17, 0),
            status="OPEN",
        )
        session.add_all([booked_slot, open_slot])
        session.commit()

        result = mark_faculty_on_leave(
            session,
            admin,
            rao_id,
            AdminLeaveRequest(reason="Medical emergency reported to dept", duration="END_OF_DAY"),
            now_utc=now_utc,
        )
        assert result.live_status == "ON_LEAVE"
        assert result.cancelled_slots_count == 2
        assert result.drained_queue_count == 3  # Riya + Aarav + Walk-In Devika
        assert result.notified_students_count == 2

        override = session.execute(
            select(StatusOverride).where(
                StatusOverride.prof_id == rao_id,
                StatusOverride.status == "ON_LEAVE",
                StatusOverride.set_by_role == "ADMIN",
                StatusOverride.is_active.is_(True),
            )
        ).scalar_one()
        assert ensure_utc(override.expires_at) > now_utc

        assert session.get(WeeklySlot, booked_slot.id).status == "CANCELLED_BY_FACULTY"
        assert session.get(WeeklySlot, open_slot.id).status == "CANCELLED_BY_FACULTY"

        remaining_active = session.execute(
            select(QueueEntry).where(
                QueueEntry.prof_id == rao_id,
                QueueEntry.status.in_(("WAITING", "CALLED", "ON_THE_WAY", "IN_MEETING", "PAUSED")),
            )
        ).scalars().all()
        assert remaining_active == []

        log = session.execute(
            select(AdminLog).where(AdminLog.action_type == "EMERGENCY_LEAVE")
        ).scalar_one()
        assert log.target_user_id == rao_id
        assert "Medical emergency" in log.details


def test_admin_reset_queue_ban_unban_and_settings(test_env) -> None:
    """Verify reset-queue closes stuck entries only, ban/unban works, and settings persist."""
    client, TestingSession = test_env
    admin_h = _auth_headers(client, "admin@syncspace.demo")
    with TestingSession() as session:
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        sen_id = _user_id_by_email(session, "sen@syncspace.demo")
        aarav_id = _user_id_by_email(session, "student@syncspace.demo")
        riya_id = _user_id_by_email(session, "riya@syncspace.demo")
        now_utc = datetime.now(timezone.utc)

        stuck_meeting = QueueEntry(
            prof_id=sen_id,
            student_id=aarav_id,
            purpose="PROJECT_REVIEW",
            status="IN_MEETING",
            position=0,
            meeting_started_at=now_utc - timedelta(minutes=45),
        )
        stuck_called = QueueEntry(
            prof_id=sen_id,
            student_id=riya_id,
            purpose="DOUBT",
            status="CALLED",
            position=0,
            called_at=now_utc - timedelta(minutes=1),
            accept_expires_at=now_utc + timedelta(minutes=1),
        )
        waiting_walkin = QueueEntry(
            prof_id=sen_id,
            student_id=None,
            is_walkin=True,
            walkin_name="Still Waiting Guest",
            purpose="SIGNATURE",
            status="WAITING",
            position=5,
        )
        session.add_all([stuck_meeting, stuck_called, waiting_walkin])
        session.commit()
        stuck_meeting_id, stuck_called_id, walkin_id = (
            stuck_meeting.id,
            stuck_called.id,
            waiting_walkin.id,
        )
        future_slot_id = _create_slot(
            session,
            sen_id,
            now_utc.astimezone(get_campus_tz()).date() + timedelta(days=5),
            time(14, 0),
            time(14, 30),
        )

    reset_resp = client.post(
        f"/api/admin/faculty/{sen_id}/reset-queue",
        json={"reason": "Professor phone lost"},
        headers=admin_h,
    )
    assert reset_resp.status_code == 200
    assert reset_resp.json()["closed_entries_count"] == 2
    assert reset_resp.json()["remaining_waiting_count"] == 1

    with TestingSession() as session:
        assert session.get(QueueEntry, stuck_meeting_id).status == "COMPLETED"
        assert session.get(QueueEntry, stuck_called_id).status == "CANCELLED"
        assert session.get(QueueEntry, walkin_id).position == 1
        assert session.execute(select(AdminLog).where(AdminLog.action_type == "RESET_QUEUE")).scalar_one()

    # Flagged students endpoint lists restricted Kabir Verma.
    flagged = client.get("/api/admin/flagged-students", headers=admin_h)
    assert flagged.status_code == 200
    assert any(s["email"] == "restricted@syncspace.demo" for s in flagged.json()["students"])

    # Ban Aarav -> drains his active queue with Dr. Rao and blocks slot booking with 403.
    banned = client.post(
        f"/api/admin/students/{aarav_id}/ban",
        json={"duration_hours": 12, "reason": "Repeated spam"},
        headers=admin_h,
    )
    assert banned.status_code == 200
    assert banned.json()["drained_queue_count"] >= 1
    assert banned.json()["student"]["banned_until"] is not None

    aarav_h = _auth_headers(client, "student@syncspace.demo")
    blocked_book = client.post(
        f"/api/slots/{future_slot_id}/book",
        json={"purpose": "DOUBT"},
        headers=aarav_h,
    )
    assert blocked_book.status_code == 403
    assert blocked_book.json()["code"] == "ACCOUNT_RESTRICTED"

    # Unban Aarav -> clears ban/cooldown/misses and restores booking access.
    unbanned = client.post(f"/api/admin/students/{aarav_id}/unban", headers=admin_h)
    assert unbanned.status_code == 200
    assert unbanned.json()["student"]["banned_until"] is None
    assert unbanned.json()["student"]["consecutive_misses"] == 0
    assert client.post(f"/api/slots/{future_slot_id}/book", json={"purpose": "DOUBT"}, headers=aarav_h).status_code == 200

    # Department settings GET/PATCH + inverted hours validation.
    current_settings = client.get("/api/admin/settings", headers=admin_h)
    assert current_settings.status_code == 200
    bad_hours = client.patch(
        "/api/admin/settings",
        json={"default_hours_start": "18:00:00", "default_hours_end": "09:00:00"},
        headers=admin_h,
    )
    assert bad_hours.status_code == 422
    patched = client.patch(
        "/api/admin/settings",
        json={"max_active_queues_per_student": 3, "missed_turn_cooldown_mins": 20},
        headers=admin_h,
    )
    assert patched.status_code == 200
    assert patched.json()["max_active_queues_per_student"] == 3
    assert patched.json()["missed_turn_cooldown_mins"] == 20

    with TestingSession() as session:
        action_types = set(session.execute(select(AdminLog.action_type)).scalars().all())
        assert {"STUDENT_BANNED", "STUDENT_UNBANNED", "SETTINGS_UPDATED"} <= action_types
        assert rao_id > 0


def test_http_admin_leave_cancels_slots_drains_queue_updates_public_qr_and_logs(test_env) -> None:
    """HTTP POST /api/admin/faculty/{id}/leave drains queue, cancels today's slots, and logs."""
    client, TestingSession = test_env
    admin_h = _auth_headers(client, "admin@syncspace.demo")
    aarav_h = _auth_headers(client, "student@syncspace.demo")
    campus_today = datetime.now(timezone.utc).astimezone(get_campus_tz()).date()

    with TestingSession() as session:
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        aarav_id = _user_id_by_email(session, "student@syncspace.demo")
        booked_slot = WeeklySlot(
            prof_id=rao_id,
            slot_date=campus_today,
            start_time=time(23, 0),
            end_time=time(23, 30),
            status="BOOKED",
            booked_by_student_id=aarav_id,
            purpose="DOUBT",
        )
        open_slot = WeeklySlot(
            prof_id=rao_id,
            slot_date=campus_today,
            start_time=time(23, 30),
            end_time=time(23, 59),
            status="OPEN",
        )
        session.add_all([booked_slot, open_slot])
        session.commit()
        booked_slot_id = booked_slot.id

    resp = client.post(
        f"/api/admin/faculty/{rao_id}/leave",
        json={"reason": "Sudden medical leave", "duration": "END_OF_DAY"},
        headers=admin_h,
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["live_status"] == "ON_LEAVE"
    assert payload["cancelled_slots_count"] == 2
    assert payload["drained_queue_count"] == 3
    assert payload["notified_students_count"] == 2
    assert payload["server_time_utc"].endswith("Z")

    mine = client.get("/api/slots/mine", headers=aarav_h)
    assert mine.status_code == 200
    cancelled = next(row for row in mine.json()["bookings"] if row["id"] == booked_slot_id)
    assert cancelled["status"] == "CANCELLED_BY_FACULTY"
    assert cancelled["cancel_reason"] == "Sudden medical leave"

    overview = client.get("/api/admin/overview", headers=admin_h)
    assert overview.status_code == 200
    assert any(log["action_type"] == "EMERGENCY_LEAVE" for log in overview.json()["recent_logs"])

    with TestingSession() as session:
        during_hours = _ist_to_utc(campus_today.year, campus_today.month, campus_today.day, 11, 0)
        cabin = build_public_cabin_status(session, rao_id, now_utc=during_hours)
        assert cabin.live_status == "ON_LEAVE"
        assert cabin.waiting_count == 0


def test_slot_booking_back_to_back_cancel_rebook_and_guards(test_env) -> None:
    """Back-to-back slots succeed, cancelled slot frees overlap window, past/role/404 guards work."""
    client, TestingSession = test_env
    campus_today = datetime.now(timezone.utc).astimezone(get_campus_tz()).date()
    future_date = campus_today + timedelta(days=6)
    past_date = campus_today - timedelta(days=1)

    with TestingSession() as session:
        rao_id = _user_id_by_email(session, "prof@syncspace.demo")
        sen_id = _user_id_by_email(session, "sen@syncspace.demo")
        s_rao = _create_slot(session, rao_id, future_date, time(10, 0), time(10, 30))
        s_next = _create_slot(session, sen_id, future_date, time(10, 30), time(11, 0))
        s_overlap = _create_slot(session, sen_id, future_date, time(10, 0), time(10, 30))
        s_past = _create_slot(session, rao_id, past_date, time(10, 0), time(10, 30))

    aarav_h = _auth_headers(client, "student@syncspace.demo")
    prof_h = _auth_headers(client, "prof@syncspace.demo")

    assert client.post(f"/api/slots/{s_rao}/book", json={"purpose": "DOUBT"}, headers=aarav_h).status_code == 200
    assert client.post(f"/api/slots/{s_next}/book", json={"purpose": "SIGNATURE"}, headers=aarav_h).status_code == 200
    assert client.post(f"/api/slots/{s_rao}/cancel", headers=aarav_h).status_code == 200
    assert client.post(f"/api/slots/{s_overlap}/book", json={"purpose": "DOUBT"}, headers=aarav_h).status_code == 200

    past_resp = client.post(f"/api/slots/{s_past}/book", json={"purpose": "DOUBT"}, headers=aarav_h)
    assert past_resp.status_code == 409
    assert past_resp.json()["code"] == "CONFLICT"

    role_resp = client.post(f"/api/slots/{s_past}/book", json={"purpose": "DOUBT"}, headers=prof_h)
    assert role_resp.status_code == 403
    assert role_resp.json()["code"] == "ROLE_FORBIDDEN"

    missing_resp = client.post("/api/slots/999999/book", json={"purpose": "DOUBT"}, headers=aarav_h)
    assert missing_resp.status_code == 404
    assert missing_resp.json()["code"] == "NOT_FOUND"
