from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.exc import OperationalError

from core.config import Settings
from database import get_db
from main import app, create_app

FICTIONAL_DB_URL = "postgresql://demo_user:demo_secret_pass@neon.invalid/demo_db?sslmode=require"
FICTIONAL_JWT_SECRET = "fictional-test-jwt-secret-key-32-chars"

client = TestClient(app)


def _make_settings(frontend_url: str = "http://localhost:5173", db_url: str = FICTIONAL_DB_URL) -> Settings:
    """Build isolated Settings using fictional values without reading backend/.env."""
    return Settings(
        _env_file=None,
        DATABASE_URL=db_url,
        JWT_SECRET=FICTIONAL_JWT_SECRET,
        FRONTEND_URL=frontend_url,
    )


def test_health_check_returns_connected_and_utc_timestamp() -> None:
    class HealthySession:
        def execute(self, _: object) -> None:
            return None

    def override_get_db():
        yield HealthySession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        response = client.get("/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    payload = response.json()
    assert set(payload.keys()) == {"status", "database", "server_time_utc"}
    assert payload["status"] == "ok"
    assert payload["database"] == "connected"

    server_time = payload["server_time_utc"]
    assert isinstance(server_time, str)
    assert server_time.endswith("Z")
    parsed = datetime.fromisoformat(server_time.replace("Z", "+00:00"))
    assert parsed.tzinfo == timezone.utc


def test_health_check_returns_503_without_leaking_db_details() -> None:
    class FailingSession:
        def execute(self, _: object) -> None:
            raise OperationalError("SELECT 1", {}, Exception(FICTIONAL_DB_URL))

    def override_get_db():
        yield FailingSession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        response = client.get("/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {
        "code": "DATABASE_UNAVAILABLE",
        "message": "Unable to reach the database. Please try again shortly.",
        "details": {},
    }
    assert "demo_secret_pass" not in response.text
    assert "neon.invalid" not in response.text


def test_cors_wildcard_disables_credentials() -> None:
    wildcard_settings = _make_settings(frontend_url="*")
    assert wildcard_settings.allowed_cors_origins == ["*"]
    assert wildcard_settings.cors_allow_credentials is False

    test_client = TestClient(create_app(wildcard_settings))
    response = test_client.options(
        "/health",
        headers={
            "Origin": "https://preview.syncspace.demo",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.headers.get("access-control-allow-origin") == "*"
    assert response.headers.get("access-control-allow-credentials") != "true"


def test_cors_explicit_origins_strip_trailing_slashes_and_enable_credentials() -> None:
    explicit_settings = _make_settings(
        frontend_url="https://app.syncspace.demo/, https://preview.syncspace.demo/ , https://app.syncspace.demo"
    )
    assert explicit_settings.allowed_cors_origins == [
        "https://app.syncspace.demo",
        "https://preview.syncspace.demo",
    ]
    assert explicit_settings.cors_allow_credentials is True

    test_client = TestClient(create_app(explicit_settings))
    allowed = test_client.options(
        "/health",
        headers={
            "Origin": "https://app.syncspace.demo",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert allowed.headers.get("access-control-allow-origin") == "https://app.syncspace.demo"
    assert allowed.headers.get("access-control-allow-credentials") == "true"

    blocked = test_client.options(
        "/health",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert blocked.headers.get("access-control-allow-origin") is None


def test_openapi_and_docs_render_cleanly() -> None:
    openapi_resp = client.get("/openapi.json")
    assert openapi_resp.status_code == 200
    assert "/health" in openapi_resp.json()["paths"]

    docs_resp = client.get("/docs")
    assert docs_resp.status_code == 200
    assert "text/html" in docs_resp.headers["content-type"]


def test_unknown_route_returns_404_standard_envelope() -> None:
    response = client.get("/nonexistent-endpoint")
    assert response.status_code == 404
    body = response.json()
    assert body["code"] == "NOT_FOUND"
    assert isinstance(body["message"], str)
    assert body["details"] == {}


def test_invalid_method_on_health_returns_405_standard_envelope() -> None:
    response = client.post("/health")
    assert response.status_code == 405
    body = response.json()
    assert body["code"] == "METHOD_NOT_ALLOWED"
    assert isinstance(body["message"], str)
    assert body["details"] == {}


def test_missing_or_blank_required_env_vars_fail_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("JWT_SECRET", raising=False)

    with pytest.raises(ValidationError):
        Settings(_env_file=None)

    with pytest.raises(ValidationError):
        Settings(_env_file=None, DATABASE_URL="   ", JWT_SECRET=FICTIONAL_JWT_SECRET)

    with pytest.raises(ValidationError):
        Settings(_env_file=None, DATABASE_URL=FICTIONAL_DB_URL, JWT_SECRET="  ")


def test_database_url_normalizes_legacy_scheme_and_preserves_sslmode() -> None:
    legacy = _make_settings(
        db_url="postgres://demo_user:demo_secret_pass@neon.invalid/demo_db?sslmode=require"
    )
    assert (
        legacy.sqlalchemy_database_url
        == "postgresql+psycopg2://demo_user:demo_secret_pass@neon.invalid/demo_db?sslmode=require"
    )
