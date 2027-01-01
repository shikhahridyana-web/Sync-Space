"""Consolidated Step B9 edge-case and Swagger/OpenAPI contract parity test suite.

Covers all critical SyncSpace error codes, race-condition guards, UTC timing rules,
privacy guarantees, and OpenAPI schema checks using 100% fictional demo data.
"""

from datetime import datetime, time, timedelta, timezone
import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401
from core.security import hash_password
from database import Base, get_db
from main import create_app
from models import AdminLog, CabinFlag, Notification, QueueEntry, StatusOverride, User, WeeklySlot
from seed import DEMO_PASSWORD, seed_database
from services.housekeeping_service import ensure_utc, get_campus_tz, run_lazy_housekeeping
from services.status_service import build_public_cabin_status

IMPLEMENTED_API_ROUTES: set[tuple[str, str]] = {
    ("GET", "/health"),
    ("POST", "/api/auth/register"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/demo-login"),
    ("GET", "/api/auth/me"),
    ("PATCH", "/api/auth/profile"),
    ("PATCH", "/api/auth/preferences"),
    ("GET", "/api/faculty"),
    ("GET", "/api/faculty/{prof_id}"),
    ("GET", "/api/faculty/{prof_id}/schedule"),
    ("POST", "/api/faculty/me/override"),
    ("DELETE", "/api/faculty/me/override"),
    ("PATCH", "/api/faculty/me/queue-mode"),
    ("POST", "/api/faculty/me/presence-checkin"),
    ("POST", "/api/faculty/me/timetable"),
    ("PATCH", "/api/faculty/me/timetable/{block_id}/cancel"),
    ("POST", "/api/faculty/{prof_id}/flag-empty"),
    ("POST", "/api/queues/join"),
    ("GET", "/api/queues/mine"),
    ("GET", "/api/queues/professor/me"),
    ("PATCH", "/api/queues/professor/me/reorder"),
    ("POST", "/api/queues/professor/me/walk-in"),
    ("POST", "/api/queues/{entry_id}/leave"),
    ("POST", "/api/queues/{entry_id}/pause"),
    ("POST", "/api/queues/{entry_id}/resume"),
    ("POST", "/api/queues/{entry_id}/call"),
    ("POST", "/api/queues/{entry_id}/accept"),
    ("POST", "/api/queues/{entry_id}/decline"),
    ("POST", "/api/queues/{entry_id}/start-meeting"),
    ("POST", "/api/queues/{entry_id}/end-meeting"),
    ("POST", "/api/queues/{entry_id}/no-show"),
    ("POST", "/api/queues/{entry_id}/mark-unreachable"),
    ("GET", "/api/slots/faculty/{prof_id}"),
    ("GET", "/api/slots/mine"),
    ("POST", "/api/slots/{slot_id}/book"),
    ("POST", "/api/slots/{slot_id}/cancel"),
    ("GET", "/api/public/cabin/{prof_id}"),
    ("GET", "/api/notifications"),
    ("POST", "/api/notifications/{notif_id}/read"),
    ("POST", "/api/notifications/read-all"),
    ("POST", "/api/notifications/heartbeat"),
    ("GET", "/api/admin/overview"),
    ("POST", "/api/admin/faculty/{prof_id}/approve"),
    ("POST", "/api/admin/faculty/{prof_id}/reject"),
    ("POST", "/api/admin/faculty/{prof_id}/leave"),
    ("POST", "/api/admin/faculty/{prof_id}/reset-queue"),
    ("POST", "/api/admin/timetables/bulk"),
    ("GET", "/api/admin/flagged-students"),
    ("POST", "/api/admin/students/{student_id}/ban"),
    ("POST", "/api/admin/students/{student_id}/unban"),
    ("GET", "/api/admin/settings"),
    ("PATCH", "/api/admin/settings"),
    ("POST", "/api/admin/reset-demo"),
}

_DEMO_HASH_CACHE: dict[str, str] = {}


def _cached_hash_password(plain: str) -> str:
    # Real salted bcrypt hash cached per plaintext so the suite stays fast without mocking auth.
    if plain not in _DEMO_HASH_CACHE:
        _DEMO_HASH_CACHE[plain] = hash_password(plain)
    return _DEMO_HASH_CACHE[plain]


@pytest.fixture()
def test_env(monkeypatch: pytest.MonkeyPatch):
    """Create an isolated in-memory SQLite DB seeded with fictional demo accounts."""
    monkeypatch.setattr("seed.hash_password", _cached_hash_password)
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


def _login_headers(client: TestClient, email: str, password: str = DEMO_PASSWORD) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    assert resp.json()["server_time_utc"].endswith("Z")
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _assert_error_envelope(resp, expected_status: int, expected_code: str) -> dict:
    assert resp.status_code == expected_status
    body = resp.json()
    assert set(body.keys()) == {"code", "message", "details"}
    assert body["code"] == expected_code
    assert isinstance(body["message"], str) and body["message"]
    assert isinstance(body["details"], dict)
    return body


def _make_open_prof(session, email: str, full_name: str, fac_id: str) -> int:
    prof = User(
        full_name=full_name,
        email=email,
        password_hash=_cached_hash_password("pass1234"),
        role="PROFESSOR",
        department="Computer Science & Engineering",
        roll_or_faculty_id=fac_id,
        designation="Assistant Professor",
        cabin_number="AB1-399",
        avatar_initials="TP",
        approval_status="APPROVED",
        queue_mode="OPEN",
        campus_only_visibility=False,
    )
    session.add(prof)
    session.flush()
    return prof.id


def _make_student(session, email: str, full_name: str, roll_no: str) -> int:
    student = User(
        full_name=full_name,
        email=email,
        password_hash=_cached_hash_password("pass1234"),
        role="STUDENT",
        department="Computer Science & Engineering",
        roll_or_faculty_id=roll_no,
        academic_year="2nd Year",
        avatar_initials="TS",
        approval_status="APPROVED",
    )
    session.add(student)
    session.flush()
    return student.id


def test_role_guards_return_403_with_standard_envelope(test_env) -> None:
    """Enforce 403 ROLE_FORBIDDEN, FACULTY_PENDING_APPROVAL, and ACCOUNT_RESTRICTED."""
    client, TestingSession = test_env
    stud_h = _login_headers(client, "student@syncspace.demo")
    prof_h = _login_headers(client, "prof@syncspace.demo")
    pending_h = _login_headers(client, "pending.prof@syncspace.demo")
    banned_h = _login_headers(client, "restricted@syncspace.demo")

    _assert_error_envelope(client.get("/api/queues/professor/me", headers=stud_h), 403, "ROLE_FORBIDDEN")
    _assert_error_envelope(client.get("/api/admin/overview", headers=stud_h), 403, "ROLE_FORBIDDEN")
    _assert_error_envelope(client.get("/api/admin/overview", headers=prof_h), 403, "ROLE_FORBIDDEN")
    _assert_error_envelope(
        client.get("/api/queues/professor/me", headers=pending_h),
        403,
        "FACULTY_PENDING_APPROVAL",
    )

    with TestingSession() as session:
        prof_id = _make_open_prof(session, "ban.guard@campus.edu", "Dr. Guard", "FAC-G1")
        session.commit()

    banned = client.post(
        "/api/queues/join",
        json={"prof_id": prof_id, "purpose": "DOUBT"},
        headers=banned_h,
    )
    body = _assert_error_envelope(banned, 403, "ACCOUNT_RESTRICTED")
    assert body["details"]["banned_until"].endswith("Z")


def test_double_join_idempotency_returns_201_then_200(test_env) -> None:
    """Double-tapping Join creates exactly 1 active ticket and returns was_duplicate_ignored=True."""
    client, TestingSession = test_env
    with TestingSession() as session:
        prof_id = _make_open_prof(session, "dup.p@campus.edu", "Dr. Idem", "FAC-I1")
        stud_id = _make_student(session, "dup.s@campus.edu", "Kriti Nair", "25CS3001")
        session.commit()

    headers = _login_headers(client, "dup.s@campus.edu", "pass1234")
    payload = {"prof_id": prof_id, "purpose": "SIGNATURE", "group_size": 1}

    first = client.post("/api/queues/join", json=payload, headers=headers)
    second = client.post("/api/queues/join", json=payload, headers=headers)

    assert first.status_code == 201
    assert first.json()["was_duplicate_ignored"] is False
    assert first.json()["server_time_utc"].endswith("Z")
    assert second.status_code == 200
    assert second.json()["was_duplicate_ignored"] is True
    assert second.json()["entry"]["id"] == first.json()["entry"]["id"]

    with TestingSession() as session:
        rows = session.execute(
            select(QueueEntry).where(QueueEntry.prof_id == prof_id, QueueEntry.student_id == stud_id)
        ).scalars().all()
        assert len(rows) == 1


def test_third_active_queue_cap_returns_409(test_env) -> None:
    """Joining a 3rd active queue fails with 409 QUEUE_CAP_EXCEEDED."""
    client, TestingSession = test_env
    with TestingSession() as session:
        p1 = _make_open_prof(session, "ec.p1@campus.edu", "Dr. Cap One", "FAC-EC1")
        p2 = _make_open_prof(session, "ec.p2@campus.edu", "Dr. Cap Two", "FAC-EC2")
        p3 = _make_open_prof(session, "ec.p3@campus.edu", "Dr. Cap Three", "FAC-EC3")
        _make_student(session, "ec.cap.s@campus.edu", "Tanvi Rao", "25CS3002")
        session.commit()

    headers = _login_headers(client, "ec.cap.s@campus.edu", "pass1234")
    assert client.post("/api/queues/join", json={"prof_id": p1, "purpose": "DOUBT"}, headers=headers).status_code == 201
    assert client.post("/api/queues/join", json={"prof_id": p2, "purpose": "DOUBT"}, headers=headers).status_code == 201

    third = client.post("/api/queues/join", json={"prof_id": p3, "purpose": "SIGNATURE"}, headers=headers)
    body = _assert_error_envelope(third, 409, "QUEUE_CAP_EXCEEDED")
    assert body["details"]["active_count"] == 2
    assert body["details"]["max_active_queues"] == 2


def test_slot_double_book_and_overlap_return_409(test_env) -> None:
    """Booking a taken slot returns 409 SLOT_TAKEN; overlapping booking returns 409 SLOT_OVERLAP."""
    client, TestingSession = test_env
    future_date = datetime.now(timezone.utc).astimezone(get_campus_tz()).date() + timedelta(days=5)
    with TestingSession() as session:
        rao_id = session.execute(select(User.id).where(User.email == "prof@syncspace.demo")).scalar_one()
        sen_id = session.execute(select(User.id).where(User.email == "sen@syncspace.demo")).scalar_one()
        s_rao = WeeklySlot(prof_id=rao_id, slot_date=future_date, start_time=time(11, 0), end_time=time(11, 30), status="OPEN")
        s_sen = WeeklySlot(prof_id=sen_id, slot_date=future_date, start_time=time(11, 15), end_time=time(11, 45), status="OPEN")
        session.add_all([s_rao, s_sen])
        session.commit()
        s_rao_id, s_sen_id = s_rao.id, s_sen.id

    aarav_h = _login_headers(client, "student@syncspace.demo")
    riya_h = _login_headers(client, "riya@syncspace.demo")

    assert client.post(f"/api/slots/{s_rao_id}/book", json={"purpose": "DOUBT"}, headers=aarav_h).status_code == 200
    _assert_error_envelope(
        client.post(f"/api/slots/{s_rao_id}/book", json={"purpose": "SIGNATURE"}, headers=riya_h),
        409,
        "SLOT_TAKEN",
    )
    overlap = _assert_error_envelope(
        client.post(f"/api/slots/{s_sen_id}/book", json={"purpose": "DOUBT"}, headers=aarav_h),
        409,
        "SLOT_OVERLAP",
    )
    assert overlap["details"]["conflicting_slot_id"] == s_rao_id


def test_expired_call_in_accept_returns_410_and_records_miss(test_env) -> None:
    """Accepting after server UTC accept_expires_at returns 410 TURN_EXPIRED and logs NO_SHOW."""
    client, TestingSession = test_env
    with TestingSession() as session:
        prof_id = _make_open_prof(session, "ec.exp.p@campus.edu", "Dr. Expire", "FAC-EC4")
        stud_id = _make_student(session, "ec.exp.s@campus.edu", "Arnav Bose", "25CS3003")
        session.commit()

    prof_h = _login_headers(client, "ec.exp.p@campus.edu", "pass1234")
    stud_h = _login_headers(client, "ec.exp.s@campus.edu", "pass1234")

    entry_id = client.post("/api/queues/join", json={"prof_id": prof_id, "purpose": "DOUBT"}, headers=stud_h).json()["entry"]["id"]
    assert client.post(f"/api/queues/{entry_id}/call", headers=prof_h).status_code == 200

    # Student sees urgent_call before expiry.
    mine = client.get("/api/queues/mine", headers=stud_h).json()
    assert mine["urgent_call"]["id"] == entry_id

    with TestingSession() as session:
        entry = session.get(QueueEntry, entry_id)
        entry.accept_expires_at = datetime.now(timezone.utc) - timedelta(seconds=10)
        session.commit()

    _assert_error_envelope(client.post(f"/api/queues/{entry_id}/accept", headers=stud_h), 410, "TURN_EXPIRED")

    with TestingSession() as session:
        assert session.get(QueueEntry, entry_id).status == "NO_SHOW"
        assert session.get(User, stud_id).consecutive_misses == 1


def test_spam_rate_limit_returns_429(test_env) -> None:
    """Rapid JOIN/LEAVE spam against the same professor triggers 429 RATE_LIMITED."""
    client, TestingSession = test_env
    with TestingSession() as session:
        prof_id = _make_open_prof(session, "ec.spam.p@campus.edu", "Dr. Limit", "FAC-EC5")
        _make_student(session, "ec.spam.s@campus.edu", "Rohan Das", "25CS3004")
        session.commit()

    headers = _login_headers(client, "ec.spam.s@campus.edu", "pass1234")
    for _ in range(3):
        joined = client.post("/api/queues/join", json={"prof_id": prof_id, "purpose": "DOUBT"}, headers=headers)
        assert joined.status_code == 201
        entry_id = joined.json()["entry"]["id"]
        assert client.post(f"/api/queues/{entry_id}/leave", headers=headers).status_code == 200

    blocked = client.post("/api/queues/join", json={"prof_id": prof_id, "purpose": "DOUBT"}, headers=headers)
    body = _assert_error_envelope(blocked, 429, "RATE_LIMITED")
    assert body["details"]["max_actions"] == 6


def test_accept_auto_pauses_other_active_and_called_queues(test_env) -> None:
    """Accepting one queue auto-pauses the student's other CALLED queue without timing it out."""
    client, TestingSession = test_env
    with TestingSession() as session:
        p1 = _make_open_prof(session, "ec.mp1@campus.edu", "Dr. Queue A", "FAC-MP1")
        p2 = _make_open_prof(session, "ec.mp2@campus.edu", "Dr. Queue B", "FAC-MP2")
        _make_student(session, "ec.mp.s@campus.edu", "Megha Roy", "25CS3005")
        session.commit()

    p1_h = _login_headers(client, "ec.mp1@campus.edu", "pass1234")
    p2_h = _login_headers(client, "ec.mp2@campus.edu", "pass1234")
    stud_h = _login_headers(client, "ec.mp.s@campus.edu", "pass1234")

    e1 = client.post("/api/queues/join", json={"prof_id": p1, "purpose": "DOUBT"}, headers=stud_h).json()["entry"]["id"]
    e2 = client.post("/api/queues/join", json={"prof_id": p2, "purpose": "SIGNATURE"}, headers=stud_h).json()["entry"]["id"]
    assert client.post(f"/api/queues/{e1}/call", headers=p1_h).status_code == 200
    assert client.post(f"/api/queues/{e2}/call", headers=p2_h).status_code == 200

    accepted = client.post(f"/api/queues/{e1}/accept", headers=stud_h)
    assert accepted.status_code == 200
    assert accepted.json()["entry"]["status"] == "ON_THE_WAY"
    assert accepted.json()["auto_paused_count"] == 1
    assert accepted.json()["server_time_utc"].endswith("Z")

    with TestingSession() as session:
        other = session.get(QueueEntry, e2)
        assert other.status == "PAUSED"
        assert other.accept_expires_at is None
        run_lazy_housekeeping(session, now_utc=datetime.now(timezone.utc) + timedelta(minutes=10), prof_id=p2)
        assert session.get(QueueEntry, e2).status == "PAUSED"


def test_public_cabin_qr_unauthenticated_and_privacy_safe(test_env) -> None:
    """Public QR endpoint requires no auth, leaks zero PII, and masks after-hours status."""
    client, TestingSession = test_env
    with TestingSession() as session:
        rao_id = session.execute(select(User.id).where(User.email == "prof@syncspace.demo")).scalar_one()

    resp = client.get(f"/api/public/cabin/{rao_id}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["prof_id"] == rao_id
    assert body["server_time_utc"].endswith("Z")
    assert "Aarav" not in resp.text
    assert "Riya" not in resp.text
    assert "25CS" not in resp.text
    assert "prof@syncspace.demo" not in resp.text

    ist = timezone(timedelta(hours=5, minutes=30))
    after_hours = datetime(2026, 12, 30, 22, 0, tzinfo=ist).astimezone(timezone.utc)
    with TestingSession() as session:
        masked = build_public_cabin_status(session, rao_id, now_utc=after_hours)
        assert masked.is_after_hours is True
        assert masked.live_status == "OFFLINE"
        assert masked.waiting_count == 0
        assert masked.estimated_wait_mins == 0


def test_openapi_swagger_contract_has_snake_case_and_error_envelopes(test_env) -> None:
    """Verify Swagger UI renders, all 40 routes match, zero camelCase keys, and ErrorResponse exists."""
    client, _ = test_env
    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "swagger" in docs.text.lower()

    spec = client.get("/openapi.json").json()
    discovered_routes = {
        (method.upper(), path)
        for path, ops in spec["paths"].items()
        for method in ops
        if method.lower() in {"get", "post", "put", "patch", "delete"}
    }
    assert discovered_routes == IMPLEMENTED_API_ROUTES

    schemas = spec["components"]["schemas"]
    assert "ErrorResponse" in schemas
    assert set(schemas["ErrorResponse"]["properties"].keys()) == {"code", "message", "details"}

    camel_leaks = [
        f"{schema_name}.{prop}"
        for schema_name, schema in schemas.items()
        for prop in schema.get("properties", {})
        if re.search(r"[A-Z]", prop)
    ]
    assert camel_leaks == []

    # Spot-check critical error responses are documented in Swagger UI metadata.
    assert "409" in spec["paths"]["/api/queues/join"]["post"]["responses"]
    assert "429" in spec["paths"]["/api/queues/join"]["post"]["responses"]
    assert "410" in spec["paths"]["/api/queues/{entry_id}/accept"]["post"]["responses"]
    assert "409" in spec["paths"]["/api/slots/{slot_id}/book"]["post"]["responses"]
    assert "403" in spec["paths"]["/api/admin/overview"]["get"]["responses"]


def test_profile_and_preferences_updates_and_validation(test_env) -> None:
    """Verify PATCH /api/auth/profile and /preferences contract, normalization, and guards."""
    client, TestingSession = test_env
    stud_h = _login_headers(client, "student@syncspace.demo")
    prof_h = _login_headers(client, "prof@syncspace.demo")

    prof_upd = client.patch(
        "/api/auth/profile",
        json={"full_name": "Aarav K. Mehta", "academic_year": "3rd Year", "push_enabled": False},
        headers=stud_h,
    )
    assert prof_upd.status_code == 200
    assert prof_upd.json()["server_time_utc"].endswith("Z")
    assert prof_upd.json()["user"]["full_name"] == "Aarav K. Mehta"
    assert prof_upd.json()["user"]["avatar_initials"] == "AM"
    assert prof_upd.json()["user"]["academic_year"] == "3rd Year"
    assert prof_upd.json()["user"]["push_enabled"] is False

    _assert_error_envelope(
        client.patch("/api/auth/profile", json={"full_name": "   "}, headers=stud_h),
        422,
        "VALIDATION_ERROR",
    )

    prefs = client.patch(
        "/api/auth/preferences",
        json={
            "theme_preference": "DARK",
            "door_qr_detail_level": "minimal",
            "campus_hours_start": "09:00:00",
            "campus_hours_end": "17:30:00",
            "accept_window_sec": 90,
            "arrival_window_sec": 300,
            "zombie_nudge_mins": 30,
        },
        headers=prof_h,
    )
    assert prefs.status_code == 200
    assert prefs.json()["user"]["theme_preference"] == "dark"
    assert prefs.json()["user"]["door_qr_detail_level"] == "MINIMAL"
    assert prefs.json()["user"]["campus_hours_start"] == "09:00:00"
    assert prefs.json()["user"]["campus_hours_end"] == "17:30:00"

    with TestingSession() as session:
        prof = session.execute(select(User).where(User.email == "prof@syncspace.demo")).scalar_one()
        assert prof.accept_window_sec == 90
        assert prof.arrival_window_sec == 300
        assert prof.zombie_nudge_mins == 30

    _assert_error_envelope(
        client.patch(
            "/api/auth/preferences",
            json={"campus_hours_start": "18:00:00", "campus_hours_end": "09:00:00"},
            headers=prof_h,
        ),
        422,
        "VALIDATION_ERROR",
    )


def test_faculty_detail_delete_override_and_presence_checkin(test_env) -> None:
    """Verify GET /api/faculty/{prof_id}, DELETE /me/override, flag-empty, and presence-checkin."""
    client, TestingSession = test_env
    stud_h = _login_headers(client, "student@syncspace.demo")
    prof_h = _login_headers(client, "prof@syncspace.demo")
    admin_h = _login_headers(client, "admin@syncspace.demo")

    with TestingSession() as session:
        rao_id = session.execute(select(User.id).where(User.email == "prof@syncspace.demo")).scalar_one()
        pending_id = session.execute(select(User.id).where(User.email == "pending.prof@syncspace.demo")).scalar_one()

    detail = client.get(f"/api/faculty/{rao_id}", headers=stud_h)
    assert detail.status_code == 200
    assert detail.json()["professor"]["id"] == rao_id
    assert detail.json()["professor"]["current_student_joined"] is True
    assert detail.json()["server_time_utc"].endswith("Z")
    _assert_error_envelope(client.get(f"/api/faculty/{pending_id}", headers=stud_h), 404, "NOT_FOUND")

    # Apply manual BUSY override, then restore auto-timetable via DELETE /me/override.
    assert client.post(
        "/api/faculty/me/override",
        json={"status": "BUSY", "expiry_rule": "30_MINS", "reason": "Phone call"},
        headers=prof_h,
    ).status_code == 200
    cleared = client.delete("/api/faculty/me/override", headers=prof_h)
    assert cleared.status_code == 200
    assert cleared.json()["professor"]["override_expires_at"] is None

    # Student flags cabin empty -> creates CABIN_CHECKIN notification and unresolved count.
    flagged = client.post(f"/api/faculty/{rao_id}/flag-empty", headers=stud_h)
    assert flagged.status_code == 201
    assert flagged.json()["unresolved_empty_flags"] == 1

    # Professor confirms presence -> resolves open flags.
    confirmed = client.post(
        "/api/faculty/me/presence-checkin",
        json={"action": "CONFIRMED_HERE"},
        headers=prof_h,
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["resolved_flags"] == 1
    assert confirmed.json()["professor"]["unresolved_empty_flags"] == 0

    # Student flags again -> professor marks SET_AWAY (30m AWAY override -> BUSY).
    assert client.post(f"/api/faculty/{rao_id}/flag-empty", headers=stud_h).status_code == 201
    set_away = client.post(
        "/api/faculty/me/presence-checkin",
        json={"action": "SET_AWAY"},
        headers=prof_h,
    )
    assert set_away.status_code == 200
    assert set_away.json()["resolved_flags"] == 1
    assert set_away.json()["professor"]["live_status"] == "BUSY"
    assert set_away.json()["professor"]["status_subtitle"].startswith("Away until ")

    # Admin emergency leave blocks DELETE /api/faculty/me/override with 409 CONFLICT.
    assert client.post(
        f"/api/admin/faculty/{rao_id}/leave",
        json={"reason": "Medical leave", "duration": "END_OF_DAY"},
        headers=admin_h,
    ).status_code == 200
    _assert_error_envelope(client.delete("/api/faculty/me/override", headers=prof_h), 409, "CONFLICT")


def test_faculty_timetable_create_generate_slots_and_cancel_notifies(test_env) -> None:
    """Verify POST /api/faculty/me/timetable and PATCH /me/timetable/{id}/cancel."""
    client, TestingSession = test_env
    prof_h = _login_headers(client, "prof@syncspace.demo")
    sen_h = _login_headers(client, "sen@syncspace.demo")
    stud_h = _login_headers(client, "student@syncspace.demo")
    free_weekday = (datetime.now(timezone.utc).astimezone(get_campus_tz()).weekday() + 5) % 7

    with TestingSession() as session:
        rao_id = session.execute(select(User.id).where(User.email == "prof@syncspace.demo")).scalar_one()

    created = client.post(
        "/api/faculty/me/timetable",
        json={
            "day_of_week": free_weekday,
            "start_time": "15:00:00",
            "end_time": "16:30:00",
            "block_type": "OFFICE_HOURS",
            "title": "Extra Project Review Hours",
            "room": "AB1-312",
            "generate_weekly_slots": True,
            "slot_duration_mins": 30,
        },
        headers=prof_h,
    )
    assert created.status_code == 201
    block_id = created.json()["block"]["id"]
    assert created.json()["slots_created"] == 3
    assert created.json()["server_time_utc"].endswith("Z")

    # Overlapping timetable block for the same professor fails with 409.
    _assert_error_envelope(
        client.post(
            "/api/faculty/me/timetable",
            json={
                "day_of_week": free_weekday,
                "start_time": "15:30:00",
                "end_time": "16:00:00",
                "block_type": "LECTURE",
                "title": "Clash",
                "room": "Room 101",
            },
            headers=prof_h,
        ),
        409,
        "CONFLICT",
    )

    # Book one generated slot, then cancel the block and verify student notification.
    slots = client.get(f"/api/slots/faculty/{rao_id}?days=10", headers=stud_h).json()["slots"]
    generated_slot = next(s for s in slots if s["start_time"] == "15:00:00" and s["status"] == "OPEN")
    assert client.post(f"/api/slots/{generated_slot['id']}/book", json={"purpose": "DOUBT"}, headers=stud_h).status_code == 200

    # Another professor cannot cancel Dr. Rao's block.
    _assert_error_envelope(
        client.patch(f"/api/faculty/me/timetable/{block_id}/cancel", json={"cancel_reason": "Nope"}, headers=sen_h),
        403,
        "ROLE_FORBIDDEN",
    )

    cancelled = client.patch(
        f"/api/faculty/me/timetable/{block_id}/cancel",
        json={"cancel_reason": "Emergency faculty senate meeting"},
        headers=prof_h,
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["block"]["is_cancelled"] is True
    assert cancelled.json()["notified_students"] == 1

    notifs = client.get("/api/notifications", headers=stud_h).json()["notifications"]
    assert any(n["notif_type"] == "SLOT_CANCELLED" and "Extra Project Review Hours" in n["title"] for n in notifs)


def test_notifications_read_read_all_and_heartbeat_reachability(test_env) -> None:
    """Verify /api/notifications/* feed, ownership guards, read-all, and heartbeat reachability."""
    client, TestingSession = test_env
    with TestingSession() as session:
        prof_id = _make_open_prof(session, "hb.p@campus.edu", "Dr. Heartbeat", "FAC-HB1")
        stud_id = _make_student(session, "hb.s@campus.edu", "Maya Sen", "25CS3099")
        other_stud_id = _make_student(session, "hb.s2@campus.edu", "Other Student", "25CS3100")
        session.add_all([
            Notification(user_id=stud_id, notif_type="GENERAL", title="Alert 1", body="First", is_read=False),
            Notification(user_id=stud_id, notif_type="GENERAL", title="Alert 2", body="Second", is_read=False),
            Notification(user_id=other_stud_id, notif_type="GENERAL", title="Private", body="Secret", is_read=False),
        ])
        session.commit()

    prof_h = _login_headers(client, "hb.p@campus.edu", "pass1234")
    stud_h = _login_headers(client, "hb.s@campus.edu", "pass1234")
    other_h = _login_headers(client, "hb.s2@campus.edu", "pass1234")

    feed = client.get("/api/notifications", headers=stud_h)
    assert feed.status_code == 200
    assert feed.json()["unread_count"] == 2
    assert len(feed.json()["notifications"]) == 2
    first_id = feed.json()["notifications"][0]["id"]

    # Another user cannot mark Maya's notification as read.
    _assert_error_envelope(client.post(f"/api/notifications/{first_id}/read", headers=other_h), 403, "ROLE_FORBIDDEN")
    _assert_error_envelope(client.post("/api/notifications/999999/read", headers=stud_h), 404, "NOT_FOUND")

    read_one = client.post(f"/api/notifications/{first_id}/read", headers=stud_h)
    assert read_one.status_code == 200
    assert read_one.json()["notification"]["is_read"] is True
    assert read_one.json()["unread_count"] == 1

    # Calling Maya before heartbeat shows is_student_reachable=False; heartbeat flips it True.
    entry_id = client.post("/api/queues/join", json={"prof_id": prof_id, "purpose": "DOUBT"}, headers=stud_h).json()["entry"]["id"]
    assert client.post(f"/api/queues/{entry_id}/call", headers=prof_h).status_code == 200
    before_hb = client.get("/api/queues/professor/me", headers=prof_h).json()
    assert before_hb["called_or_on_the_way"]["is_student_reachable"] is False

    hb = client.post("/api/notifications/heartbeat", headers=stud_h)
    assert hb.status_code == 200
    assert hb.json()["ok"] is True
    assert hb.json()["last_heartbeat_at"].endswith("Z")

    after_hb = client.get("/api/queues/professor/me", headers=prof_h).json()
    assert after_hb["called_or_on_the_way"]["is_student_reachable"] is True

    # Read-all clears both the original unread item and the CALL_IN notification.
    read_all = client.post("/api/notifications/read-all", headers=stud_h)
    assert read_all.status_code == 200
    assert read_all.json()["unread_count"] == 0
    assert read_all.json()["marked_count"] >= 2


def test_admin_reset_demo_rejects_student_with_403(test_env) -> None:
    """Student JWT calling POST /api/admin/reset-demo receives 403 ROLE_FORBIDDEN."""
    client, _ = test_env
    stud_h = _login_headers(client, "student@syncspace.demo")
    _assert_error_envelope(client.post("/api/admin/reset-demo", headers=stud_h), 403, "ROLE_FORBIDDEN")


def _mutate_state_before_reset(
    client: TestClient,
    admin_h: dict[str, str],
    prof_h: dict[str, str],
    stud_h: dict[str, str],
) -> None:
    """Modify approvals, queue mode, queue entries, and weekly slots away from defaults."""
    assert client.post("/api/admin/faculty/8/approve", headers=admin_h).status_code == 200
    assert client.patch("/api/faculty/me/queue-mode", json={"queue_mode": "CLOSED"}, headers=prof_h).status_code == 200
    walkin_resp = client.post(
        "/api/queues/professor/me/walk-in",
        json={"walkin_name": "Temp Guest", "walkin_roll": "25CS9999", "purpose": "SIGNATURE", "group_size": 1, "placement": "END"},
        headers=prof_h,
    )
    assert walkin_resp.status_code == 201
    rao_slots = client.get("/api/slots/faculty/4", headers=stud_h).json()["slots"]
    open_slot = next(slot for slot in rao_slots if slot["status"] == "OPEN")
    assert client.post(f"/api/slots/{open_slot['id']}/book", json={"purpose": "DOUBT"}, headers=stud_h).status_code == 200


def _assert_reset_db_defaults(TestingSession) -> None:
    """Verify deterministic user IDs, restored defaults, row counts, and DEMO_RESET log."""
    with TestingSession() as session:
        rao = session.execute(select(User).where(User.email == "prof@syncspace.demo")).scalar_one()
        kapoor = session.execute(select(User).where(User.email == "pending.prof@syncspace.demo")).scalar_one()
        admin = session.execute(select(User).where(User.email == "admin@syncspace.demo")).scalar_one()
        assert rao.id == 4 and rao.queue_mode == "OPEN"
        assert kapoor.id == 8 and kapoor.approval_status == "PENDING"
        assert admin.id == 9

        queue_rows = session.execute(select(QueueEntry)).scalars().all()
        slot_rows = session.execute(select(WeeklySlot)).scalars().all()
        assert len(queue_rows) == 3
        assert len(slot_rows) == 12
        assert sum(1 for slot in slot_rows if slot.status == "BOOKED") == 1

        logs = session.execute(select(AdminLog)).scalars().all()
        assert len(logs) == 1
        assert logs[0].action_type == "DEMO_RESET"
        assert logs[0].admin_id == 9
        assert logs[0].details == (
            "Restored all demo accounts, queues, slots, overrides, and timetables to default seed state."
        )


def test_admin_reset_demo_restores_defaults_and_logs_audit(test_env) -> None:
    """Admin reset restores seed state, deterministic IDs, and logs DEMO_RESET."""
    client, TestingSession = test_env
    admin_h = _login_headers(client, "admin@syncspace.demo")
    prof_h = _login_headers(client, "prof@syncspace.demo")
    stud_h = _login_headers(client, "student@syncspace.demo")
    _mutate_state_before_reset(client, admin_h, prof_h, stud_h)

    reset_resp = client.post("/api/admin/reset-demo", headers=admin_h)
    assert reset_resp.status_code == 200
    payload = reset_resp.json()
    assert payload["status"] == "reset_complete"
    assert isinstance(payload["message"], str) and payload["message"]
    assert payload["server_time_utc"].endswith("Z")
    assert payload["counts"] == {
        "students": 3,
        "faculty": 5,
        "admins": 1,
        "queue_entries": 3,
        "weekly_slots": 12,
    }
    _assert_reset_db_defaults(TestingSession)
    assert client.get("/api/admin/overview", headers=admin_h).status_code == 200
