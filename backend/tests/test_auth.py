from datetime import datetime, timezone

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models  # noqa: F401
from core.security import require_admin, require_professor, require_student
from database import Base, get_db
from main import create_app
from models import QueueEntry, User, WeeklySlot
from seed import DEMO_PASSWORD, seed_database

EXPECTED_TABLES = {
    "users",
    "timetables",
    "status_overrides",
    "queue_entries",
    "weekly_slots",
    "cabin_flags",
    "queue_action_logs",
    "notifications",
    "department_settings",
    "admin_logs",
}

EXPECTED_USER_KEYS = {
    "id",
    "full_name",
    "email",
    "role",
    "department",
    "roll_or_faculty_id",
    "academic_year",
    "designation",
    "cabin_number",
    "avatar_initials",
    "profile_completed",
    "approval_status",
    "consecutive_misses",
    "cooldown_until",
    "banned_until",
    "ban_reason",
    "queue_mode",
    "campus_hours_start",
    "campus_hours_end",
    "campus_only_visibility",
    "door_qr_detail_level",
    "push_enabled",
    "backup_alerts_enabled",
    "theme_preference",
}


@pytest.fixture()
def test_env():
    """Spin up an isolated in-memory SQLite DB with fresh schema and role-guard test routes."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    app = create_app()

    @app.get("/_test/student")
    def student_probe(user: User = Depends(require_student)) -> dict[str, int]:
        return {"user_id": user.id}

    @app.get("/_test/professor")
    def professor_probe(user: User = Depends(require_professor)) -> dict[str, int]:
        return {"user_id": user.id}

    @app.get("/_test/admin")
    def admin_probe(user: User = Depends(require_admin)) -> dict[str, int]:
        return {"user_id": user.id}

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
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_metadata_contains_all_schema_tables_and_unique_constraints() -> None:
    assert EXPECTED_TABLES.issubset(set(Base.metadata.tables.keys()))

    weekly_slot_constraints = {c.name for c in WeeklySlot.__table__.constraints}
    assert "uq_weekly_slots_prof_time" in weekly_slot_constraints

    queue_indexes = {idx.name for idx in QueueEntry.__table__.indexes}
    assert "uq_active_student_prof_queue" in queue_indexes


def test_register_student_and_duplicate_email_returns_409(test_env) -> None:
    client, _ = test_env
    payload = {
        "full_name": "Neha Joshi",
        "email": "Neha.Joshi@campus.edu",
        "password": "password123",
        "role": "STUDENT",
        "department": "Computer Science & Engineering",
        "roll_or_faculty_id": "25CS1201",
        "academic_year": "2nd Year",
    }

    created = client.post("/api/auth/register", json=payload)
    assert created.status_code == 201
    body = created.json()
    assert body["token_type"] == "bearer"
    assert body["server_time_utc"].endswith("Z")
    assert set(body["user"].keys()) == EXPECTED_USER_KEYS
    assert "password_hash" not in body["user"]
    assert body["user"]["email"] == "neha.joshi@campus.edu"
    assert body["user"]["approval_status"] == "APPROVED"
    assert body["user"]["avatar_initials"] == "NJ"

    duplicate = client.post(
        "/api/auth/register",
        json={**payload, "email": "neha.joshi@campus.edu"},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "EMAIL_ALREADY_EXISTS"
    assert "details" in duplicate.json()


def test_register_professor_stays_pending_and_admin_signup_blocked(test_env) -> None:
    client, _ = test_env

    prof_resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Dr. Kavita Bose",
            "email": "kavita.bose@campus.edu",
            "password": "password123",
            "role": "PROFESSOR",
            "roll_or_faculty_id": "FAC-CSE-99",
            "designation": "Assistant Professor",
            "cabin_number": "AB1-505",
        },
    )
    assert prof_resp.status_code == 201
    prof_body = prof_resp.json()
    assert prof_body["user"]["approval_status"] == "PENDING"
    assert prof_body["user"]["avatar_initials"] == "KB"

    # Pending faculty must be blocked from approved professor endpoints.
    blocked = client.get(
        "/_test/professor",
        headers={"Authorization": f"Bearer {prof_body['access_token']}"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "FACULTY_PENDING_APPROVAL"

    admin_attempt = client.post(
        "/api/auth/register",
        json={
            "full_name": "Fake Admin",
            "email": "fake.admin@campus.edu",
            "password": "password123",
            "role": "ADMIN",
            "roll_or_faculty_id": "ADM-999",
        },
    )
    assert admin_attempt.status_code == 422
    assert admin_attempt.json()["code"] == "VALIDATION_ERROR"


def test_login_valid_and_generic_401_on_invalid_credentials(test_env) -> None:
    client, _ = test_env

    ok = client.post(
        "/api/auth/login",
        json={"email": "student@syncspace.demo", "password": DEMO_PASSWORD},
    )
    assert ok.status_code == 200
    assert ok.json()["user"]["email"] == "student@syncspace.demo"

    bad_pw = client.post(
        "/api/auth/login",
        json={"email": "student@syncspace.demo", "password": "wrongpassword"},
    )
    unknown = client.post(
        "/api/auth/login",
        json={"email": "ghost@syncspace.demo", "password": DEMO_PASSWORD},
    )
    assert bad_pw.status_code == 401
    assert unknown.status_code == 401
    assert bad_pw.json() == unknown.json()
    assert bad_pw.json()["code"] == "UNAUTHORIZED"


def test_demo_login_and_auth_me_contract(test_env) -> None:
    client, _ = test_env

    for role in ("student", "professor", "admin", "PENDING_PROFESSOR", "RESTRICTED_STUDENT"):
        resp = client.post("/api/auth/demo-login", json={"role": role})
        assert resp.status_code == 200
        assert resp.json()["access_token"]

    invalid = client.post("/api/auth/demo-login", json={"role": "superadmin"})
    assert invalid.status_code == 422

    unauth = client.get("/api/auth/me")
    assert unauth.status_code == 401
    assert unauth.json()["code"] == "UNAUTHORIZED"

    bad_token = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert bad_token.status_code == 401
    assert bad_token.json()["code"] == "UNAUTHORIZED"

    headers = _auth_headers(client, "STUDENT")
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    data = me.json()
    assert set(data.keys()) == {"user", "unread_notifications", "server_time_utc"}
    assert set(data["user"].keys()) == EXPECTED_USER_KEYS
    assert data["unread_notifications"] == 1
    parsed = datetime.fromisoformat(data["server_time_utc"].replace("Z", "+00:00"))
    assert parsed.tzinfo == timezone.utc


def test_role_guards_enforce_strict_isolation_and_approval(test_env) -> None:
    client, _ = test_env
    student_h = _auth_headers(client, "student")
    prof_h = _auth_headers(client, "professor")
    pending_h = _auth_headers(client, "PENDING_PROFESSOR")
    admin_h = _auth_headers(client, "admin")

    assert client.get("/_test/student", headers=student_h).status_code == 200
    assert client.get("/_test/professor", headers=student_h).json()["code"] == "ROLE_FORBIDDEN"
    assert client.get("/_test/admin", headers=student_h).status_code == 403

    assert client.get("/_test/professor", headers=prof_h).status_code == 200
    assert client.get("/_test/student", headers=prof_h).status_code == 403
    assert client.get("/_test/admin", headers=prof_h).status_code == 403

    pending_resp = client.get("/_test/professor", headers=pending_h)
    assert pending_resp.status_code == 403
    assert pending_resp.json()["code"] == "FACULTY_PENDING_APPROVAL"

    assert client.get("/_test/admin", headers=admin_h).status_code == 200
    assert client.get("/_test/professor", headers=admin_h).status_code == 403
    assert client.get("/_test/student", headers=admin_h).status_code == 403


def test_seed_database_is_idempotent(test_env) -> None:
    _, TestingSession = test_env

    def snapshot(session) -> dict[str, int]:
        return {
            table: int(session.execute(select(func.count()).select_from(text(table))).scalar_one())
            for table in ("users", "timetables", "weekly_slots", "status_overrides", "queue_entries", "notifications")
        }

    with TestingSession() as session:
        before = snapshot(session)
        seed_database(session)
        session.commit()
        after = snapshot(session)

    assert before == after
    assert after["users"] == 9
    assert after["queue_entries"] == 3
