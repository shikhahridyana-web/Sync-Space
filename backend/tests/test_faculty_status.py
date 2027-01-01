from datetime import datetime, time, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401
from core.errors import SyncSpaceError
from core.security import hash_password
from database import Base, get_db
from main import create_app
from models import Notification, QueueEntry, StatusOverride, Timetable, User, WeeklySlot
from schemas.faculty import ManualOverrideRequest
from seed import seed_database
from services.housekeeping_service import ensure_utc
from services.status_service import apply_manual_override, compute_faculty_status

IST = timezone(timedelta(hours=5, minutes=30))

EXPECTED_FACULTY_CARD_KEYS = {
    "id",
    "full_name",
    "designation",
    "department",
    "cabin_number",
    "avatar_initials",
    "live_status",
    "status_source",
    "status_subtitle",
    "override_expires_at",
    "override_reason",
    "queue_mode",
    "waiting_count",
    "walkin_count",
    "estimated_wait_mins",
    "next_free_estimate",
    "next_class",
    "open_slots_count",
    "current_student_joined",
    "current_student_entry_id",
    "unresolved_empty_flags",
}

EXPECTED_BLOCK_KEYS = {
    "id",
    "day_of_week",
    "start_time",
    "end_time",
    "block_type",
    "title",
    "room",
    "is_cancelled",
    "cancel_reason",
    "live_state",
    "booked_slots_count",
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


def _auth_headers(client: TestClient, role: str) -> dict[str, str]:
    resp = client.post("/api/auth/demo-login", json={"role": role})
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _create_prof(session, email: str = "test.prof@campus.edu", queue_mode: str = "OPEN") -> User:
    prof = User(
        full_name="Dr. Test Faculty",
        email=email,
        password_hash=hash_password("pass1234"),
        role="PROFESSOR",
        department="Computer Science & Engineering",
        roll_or_faculty_id="FAC-T-01",
        designation="Professor",
        cabin_number="AB3-201",
        avatar_initials="TF",
        approval_status="APPROVED",
        queue_mode=queue_mode,
        campus_hours_start=time(8, 30),
        campus_hours_end=time(18, 0),
        campus_only_visibility=True,
    )
    session.add(prof)
    session.flush()
    return prof


def _add_timetable(
    session,
    prof_id: int,
    day_of_week: int,
    start_t: time,
    end_t: time,
    block_type: str,
    title: str,
    is_cancelled: bool = False,
) -> Timetable:
    block = Timetable(
        prof_id=prof_id,
        day_of_week=day_of_week,
        start_time=start_t,
        end_time=end_t,
        block_type=block_type,
        title=title,
        room="Room 101",
        is_cancelled=is_cancelled,
    )
    session.add(block)
    session.flush()
    return block


def test_status_priority_order_end_to_end(test_env) -> None:
    """Verify ON_LEAVE > IN_MEETING > manual override > after-hours > timetable > fallback."""
    _, TestingSession = test_env
    # Monday 2026-12-28 (weekday() == 0).
    class_time_utc = _ist_to_utc(2026, 12, 28, 10, 30)
    office_time_utc = _ist_to_utc(2026, 12, 28, 12, 30)
    after_hours_utc = _ist_to_utc(2026, 12, 28, 20, 0)

    with TestingSession() as session:
        prof = _create_prof(session, queue_mode="CLOSED")
        admin = session.execute(select(User).where(User.role == "ADMIN")).scalar_one()
        student = session.execute(select(User).where(User.email == "student@syncspace.demo")).scalar_one()
        _add_timetable(session, prof.id, 0, time(10, 0), time(11, 0), "LECTURE", "Compilers")
        _add_timetable(session, prof.id, 0, time(12, 0), time(13, 0), "OFFICE_HOURS", "Office Hours")
        _add_timetable(session, prof.id, 0, time(19, 30), time(20, 30), "LECTURE", "Late Seminar")
        session.commit()

        # Priority 5: Timetable blocks drive status inside campus hours.
        assert compute_faculty_status(session, prof.id, class_time_utc).live_status == "IN_CLASS"
        assert compute_faculty_status(session, prof.id, office_time_utc).live_status == "FREE"

        # Priority 4: Privacy rule hides live presence outside campus hours even if a block exists.
        after_hours = compute_faculty_status(session, prof.id, after_hours_utc)
        assert after_hours.live_status == "OFFLINE"
        assert after_hours.status_source == "AFTER_HOURS"

        # Priority 3: Active manual override (AWAY maps to 7-state BUSY) beats timetable & after-hours.
        away = StatusOverride(
            prof_id=prof.id,
            status="AWAY",
            expiry_rule="30_MINS",
            set_by_user_id=prof.id,
            set_by_role="PROFESSOR",
            is_active=True,
            expires_at=class_time_utc + timedelta(minutes=30),
        )
        session.add(away)
        session.commit()
        away_card = compute_faculty_status(session, prof.id, class_time_utc)
        assert away_card.live_status == "BUSY"
        assert away_card.status_subtitle.startswith("Away until ")

        # Priority 2: Active IN_MEETING beats manual override and timetable.
        meeting = QueueEntry(
            prof_id=prof.id,
            student_id=student.id,
            purpose="DOUBT",
            status="IN_MEETING",
            position=1,
        )
        session.add(meeting)
        session.commit()
        assert compute_faculty_status(session, prof.id, class_time_utc).live_status == "IN_MEETING"

        # Priority 1: Active Admin ON_LEAVE beats IN_MEETING.
        admin_leave = StatusOverride(
            prof_id=prof.id,
            status="ON_LEAVE",
            expiry_rule="END_OF_DAY",
            reason="Sick leave",
            set_by_user_id=admin.id,
            set_by_role="ADMIN",
            is_active=True,
            expires_at=class_time_utc + timedelta(hours=6),
        )
        session.add(admin_leave)
        session.commit()
        leave_card = compute_faculty_status(session, prof.id, class_time_utc)
        assert leave_card.live_status == "ON_LEAVE"
        assert leave_card.status_source == "ADMIN_OVERRIDE"


def test_cancelled_block_and_closing_soon_behavior(test_env) -> None:
    _, TestingSession = test_env
    now_utc = _ist_to_utc(2026, 12, 28, 10, 30)

    with TestingSession() as session:
        prof = _create_prof(session, email="closing@campus.edu", queue_mode="CLOSING_SOON")
        _add_timetable(
            session, prof.id, 0, time(10, 0), time(11, 0), "LECTURE", "Cancelled Class", is_cancelled=True
        )
        session.commit()

        card = compute_faculty_status(session, prof.id, now_utc)
        assert card.live_status == "CLOSING_SOON"
        assert card.queue_mode == "CLOSING_SOON"


def test_override_expiry_rules_and_fallbacks(test_env) -> None:
    """Verify server UTC expiry math for 30_MINS, UNTIL_NEXT_CLASS, END_OF_DAY, and CUSTOM."""
    _, TestingSession = test_env
    morning_utc = _ist_to_utc(2026, 12, 28, 10, 0)
    evening_utc = _ist_to_utc(2026, 12, 28, 19, 0)

    with TestingSession() as session:
        prof = _create_prof(session, email="expiry@campus.edu")
        _add_timetable(session, prof.id, 0, time(11, 30), time(12, 30), "LECTURE", "Systems")
        session.commit()

        # 30_MINS
        res_30 = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="BUSY", expiry_rule="30_MINS", reason="Call"),
            now_utc=morning_utc,
        )
        assert res_30.professor.override_expires_at == "2026-12-28T05:00:00Z"

        # UNTIL_NEXT_CLASS stops at 11:30 AM IST (06:00:00 UTC) and supersedes prior override.
        res_next = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="FREE", expiry_rule="UNTIL_NEXT_CLASS"),
            now_utc=morning_utc,
        )
        assert res_next.professor.override_expires_at == "2026-12-28T06:00:00Z"
        active_count = len(
            session.execute(
                select(StatusOverride).where(
                    StatusOverride.prof_id == prof.id, StatusOverride.is_active.is_(True)
                )
            ).scalars().all()
        )
        assert active_count == 1

        # END_OF_DAY during campus hours stops at 18:00 IST (12:30:00 UTC).
        res_eod = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="AWAY", expiry_rule="END_OF_DAY"),
            now_utc=morning_utc,
        )
        assert res_eod.professor.override_expires_at == "2026-12-28T12:30:00Z"
        assert res_eod.professor.live_status == "BUSY"

        # UNTIL_NEXT_CLASS after hours with no classes left falls back to 23:59:59 local time.
        res_late = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="BUSY", expiry_rule="UNTIL_NEXT_CLASS"),
            now_utc=evening_utc,
        )
        expected_late = datetime(2026, 12, 28, 23, 59, 59, tzinfo=IST).astimezone(timezone.utc)
        parsed_late = datetime.fromisoformat(res_late.professor.override_expires_at.replace("Z", "+00:00"))
        assert parsed_late == expected_late

        # Past CUSTOM timestamp is rejected with 422.
        with pytest.raises(SyncSpaceError) as exc_info:
            apply_manual_override(
                session,
                prof,
                ManualOverrideRequest(
                    status="BUSY",
                    expiry_rule="CUSTOM",
                    custom_expires_at=morning_utc - timedelta(minutes=5),
                ),
                now_utc=morning_utc,
            )
        assert exc_info.value.status_code == 422


def test_expired_override_falls_back_and_sweeps_lazily(test_env) -> None:
    _, TestingSession = test_env
    start_utc = _ist_to_utc(2026, 12, 28, 10, 0)

    with TestingSession() as session:
        prof = _create_prof(session, email="autofallback@campus.edu")
        _add_timetable(session, prof.id, 0, time(10, 0), time(11, 0), "LECTURE", "Algorithms")
        session.commit()

        res = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="FREE", expiry_rule="30_MINS"),
            now_utc=start_utc,
        )
        assert res.professor.live_status == "FREE"

        # Once 30 minutes pass, lazy sweep marks the override inactive and restores IN_CLASS.
        after_expiry = start_utc + timedelta(minutes=31)
        fallback = compute_faculty_status(session, prof.id, after_expiry)
        assert fallback.live_status == "IN_CLASS"
        assert fallback.status_source == "AUTO_TIMETABLE"
        assert fallback.override_expires_at is None

        stored = session.execute(
            select(StatusOverride).where(StatusOverride.prof_id == prof.id)
        ).scalar_one()
        assert stored.is_active is False


def test_override_cancels_called_entry_and_blocks_replacing_admin_leave(test_env) -> None:
    _, TestingSession = test_env
    now_utc = _ist_to_utc(2026, 12, 28, 11, 0)

    with TestingSession() as session:
        prof = _create_prof(session, email="cancelcall@campus.edu")
        admin = session.execute(select(User).where(User.role == "ADMIN")).scalar_one()
        student = session.execute(select(User).where(User.email == "student@syncspace.demo")).scalar_one()
        called = QueueEntry(
            prof_id=prof.id,
            student_id=student.id,
            purpose="SIGNATURE",
            status="CALLED",
            position=1,
            called_at=now_utc - timedelta(seconds=20),
            accept_expires_at=now_utc + timedelta(seconds=100),
        )
        session.add(called)
        session.commit()

        res = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="BUSY", expiry_rule="30_MINS", reason="Urgent call"),
            now_utc=now_utc,
        )
        assert res.cancelled_call_count == 1
        session.refresh(called)
        assert called.status == "CANCELLED"
        notif = session.execute(
            select(Notification).where(
                Notification.user_id == student.id,
                Notification.notif_type == "CALL_CANCELLED",
            )
        ).scalar_one()
        assert "Urgent call" in notif.body

        session.add(
            StatusOverride(
                prof_id=prof.id,
                status="ON_LEAVE",
                expiry_rule="END_OF_DAY",
                set_by_user_id=admin.id,
                set_by_role="ADMIN",
                is_active=True,
                expires_at=now_utc + timedelta(hours=5),
            )
        )
        session.commit()
        with pytest.raises(SyncSpaceError) as exc_info:
            apply_manual_override(
                session,
                prof,
                ManualOverrideRequest(status="FREE", expiry_rule="30_MINS"),
                now_utc=now_utc,
            )
        assert exc_info.value.status_code == 409
        assert exc_info.value.code == "CONFLICT"


def test_get_faculty_directory_filters_and_excludes_pending(test_env) -> None:
    client, _ = test_env
    student_h = _auth_headers(client, "STUDENT")

    resp = client.get("/api/faculty?department=CSE&sort=wait", headers=student_h)
    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == {"faculty", "server_time_utc"}
    assert body["server_time_utc"].endswith("Z")

    names = [card["full_name"] for card in body["faculty"]]
    assert "Dr. Arjun Kapoor" not in names  # Pending faculty must stay hidden.
    assert "Dr. Vikram Rao" in names

    rao = next(card for card in body["faculty"] if card["full_name"] == "Dr. Vikram Rao")
    assert set(rao.keys()) == EXPECTED_FACULTY_CARD_KEYS
    assert "closing_soon" not in rao
    assert rao["waiting_count"] == 3
    assert rao["walkin_count"] == 1
    assert rao["estimated_wait_mins"] == 21  # DOUBT(6) + PROJECT_REVIEW(12) + SIGNATURE(3)
    assert rao["current_student_joined"] is True
    assert rao["current_student_entry_id"] is not None

    filtered = client.get("/api/faculty?search=iyer&queue_open=false", headers=student_h)
    assert filtered.status_code == 200
    assert [c["full_name"] for c in filtered.json()["faculty"]] == ["Dr. Rajesh Iyer"]


def test_get_faculty_schedule_contract_and_404(test_env) -> None:
    client, TestingSession = test_env
    student_h = _auth_headers(client, "STUDENT")

    with TestingSession() as session:
        rao = session.execute(select(User).where(User.email == "prof@syncspace.demo")).scalar_one()
        pending = session.execute(
            select(User).where(User.email == "pending.prof@syncspace.demo")
        ).scalar_one()
        rao_id = rao.id
        pending_id = pending.id
        # Book one slot inside Dr. Rao's next matching block so booked_slots_count > 0.
        rao_block = session.execute(
            select(Timetable).where(Timetable.prof_id == rao_id).order_by(Timetable.id.asc())
        ).scalars().first()
        today_local = datetime.now(IST).date()
        occurrence = today_local + timedelta(days=(rao_block.day_of_week - today_local.weekday()) % 7)
        if not session.execute(
            select(WeeklySlot).where(
                WeeklySlot.prof_id == rao_id,
                WeeklySlot.slot_date == occurrence,
                WeeklySlot.start_time == rao_block.start_time,
            )
        ).scalar_one_or_none():
            slot_end = (datetime.combine(occurrence, rao_block.start_time) + timedelta(minutes=30)).time()
            session.add(
                WeeklySlot(
                    prof_id=rao_id,
                    slot_date=occurrence,
                    start_time=rao_block.start_time,
                    end_time=slot_end,
                    status="BOOKED",
                )
            )
            session.commit()

    resp = client.get(f"/api/faculty/{rao_id}/schedule", headers=student_h)
    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == {"prof_id", "today_day_of_week", "blocks", "server_time_utc"}
    assert body["prof_id"] == rao_id
    assert len(body["blocks"]) >= 1
    assert set(body["blocks"][0].keys()) == EXPECTED_BLOCK_KEYS
    assert all(
        b["live_state"] in {"DONE", "ACTIVE", "UPCOMING", "CANCELLED", "SCHEDULED"}
        for b in body["blocks"]
    )
    assert any(b["booked_slots_count"] >= 1 for b in body["blocks"])

    assert client.get(f"/api/faculty/{pending_id}/schedule", headers=student_h).status_code == 404
    assert client.get("/api/faculty/999999/schedule", headers=student_h).status_code == 404


def test_override_endpoint_auth_and_success(test_env) -> None:
    client, _ = test_env
    student_h = _auth_headers(client, "STUDENT")
    pending_h = _auth_headers(client, "PENDING_PROFESSOR")
    prof_h = _auth_headers(client, "PROFESSOR")

    payload = {"status": "BUSY", "expiry_rule": "30_MINS", "reason": "Department call"}

    unauth = client.post("/api/faculty/me/override", json=payload)
    assert unauth.status_code == 401
    assert unauth.json()["code"] == "UNAUTHORIZED"

    forbidden = client.post("/api/faculty/me/override", json=payload, headers=student_h)
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "ROLE_FORBIDDEN"

    pending = client.post("/api/faculty/me/override", json=payload, headers=pending_h)
    assert pending.status_code == 403
    assert pending.json()["code"] == "FACULTY_PENDING_APPROVAL"

    ok = client.post("/api/faculty/me/override", json=payload, headers=prof_h)
    assert ok.status_code == 200
    body = ok.json()
    assert set(body.keys()) == {"professor", "cancelled_call_count", "server_time_utc"}
    assert body["professor"]["live_status"] == "BUSY"
    assert body["professor"]["status_source"] == "MANUAL_OVERRIDE"
    assert body["professor"]["override_reason"] == "Department call"
    assert body["cancelled_call_count"] == 0
    expires = ensure_utc(datetime.fromisoformat(body["professor"]["override_expires_at"].replace("Z", "+00:00")))
    server_now = ensure_utc(datetime.fromisoformat(body["server_time_utc"].replace("Z", "+00:00")))
    assert timedelta(minutes=29) <= (expires - server_now) <= timedelta(minutes=31)


def test_professor_on_leave_beats_in_meeting_and_override_beats_after_hours(test_env) -> None:
    """Verify professor-set ON_LEAVE beats IN_MEETING and manual overrides beat AFTER_HOURS."""
    _, TestingSession = test_env
    day_utc = _ist_to_utc(2026, 12, 28, 11, 0)
    after_hours_utc = _ist_to_utc(2026, 12, 28, 20, 0)

    with TestingSession() as session:
        prof = _create_prof(session, email="profleave@campus.edu", queue_mode="CLOSED")
        student = session.execute(select(User).where(User.email == "student@syncspace.demo")).scalar_one()
        meeting = QueueEntry(
            prof_id=prof.id,
            student_id=student.id,
            purpose="DOUBT",
            status="IN_MEETING",
            position=1,
        )
        session.add(meeting)
        session.commit()

        closed_card = compute_faculty_status(session, prof.id, day_utc)
        assert closed_card.live_status == "IN_MEETING"

        # Professor ON_LEAVE override must supersede IN_MEETING with MANUAL_OVERRIDE source.
        res_leave = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="ON_LEAVE", expiry_rule="1_HOUR", reason="Medical leave"),
            now_utc=day_utc,
        )
        assert res_leave.professor.live_status == "ON_LEAVE"
        assert res_leave.professor.status_source == "MANUAL_OVERRIDE"

        # Replacing ON_LEAVE with FREE while meeting is active falls back to Priority 2 (IN_MEETING).
        res_still_meeting = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="FREE", expiry_rule="1_HOUR"),
            now_utc=day_utc,
        )
        assert res_still_meeting.professor.live_status == "IN_MEETING"

        # Once meeting ends, active non-expired override beats AFTER_HOURS.
        meeting.status = "COMPLETED"
        session.commit()
        res_after = apply_manual_override(
            session,
            prof,
            ManualOverrideRequest(status="FREE", expiry_rule="1_HOUR"),
            now_utc=after_hours_utc,
        )
        assert res_after.professor.live_status == "FREE"
        assert res_after.professor.status_source == "MANUAL_OVERRIDE"


def test_closed_queue_blank_filters_and_custom_utc_validation(test_env) -> None:
    """Verify CLOSED queue fallback, blank query param handling, and 422 CUSTOM validation."""
    client, TestingSession = test_env
    student_h = _auth_headers(client, "STUDENT")
    prof_h = _auth_headers(client, "PROFESSOR")
    day_utc = _ist_to_utc(2026, 12, 28, 11, 0)

    with TestingSession() as session:
        closed_prof = _create_prof(session, email="closed@campus.edu", queue_mode="CLOSED")
        session.commit()
        card = compute_faculty_status(session, closed_prof.id, day_utc)
        assert card.live_status == "OFFLINE"
        assert card.status_source == "QUEUE_MODE"
        assert card.next_free_estimate == "Queue Closed"

    blank_filter = client.get("/api/faculty?status=%20&department=%20", headers=student_h)
    assert blank_filter.status_code == 200
    assert len(blank_filter.json()["faculty"]) >= 4

    missing_custom = client.post(
        "/api/faculty/me/override",
        json={"status": "BUSY", "expiry_rule": "CUSTOM"},
        headers=prof_h,
    )
    assert missing_custom.status_code == 422
    assert missing_custom.json()["code"] == "VALIDATION_ERROR"

    future_ist = (datetime.now(IST) + timedelta(minutes=45)).replace(microsecond=0)
    custom_ok = client.post(
        "/api/faculty/me/override",
        json={
            "status": "BUSY",
            "expiry_rule": "CUSTOM",
            "custom_expires_at": future_ist.isoformat(),
        },
        headers=prof_h,
    )
    assert custom_ok.status_code == 200
    assert custom_ok.json()["professor"]["override_expires_at"].endswith("Z")
