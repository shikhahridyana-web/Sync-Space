from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from database import get_db
from main import app

client = TestClient(app)


def test_health_check_returns_connected_and_utc_timestamp() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["database"] == "connected"

    server_time = payload["server_time_utc"]
    assert isinstance(server_time, str)
    assert server_time.endswith("Z")
    parsed = datetime.fromisoformat(server_time.replace("Z", "+00:00"))
    assert parsed.tzinfo == timezone.utc


def test_health_check_returns_503_on_database_error() -> None:
    class FailingSession:
        def execute(self, _: object) -> None:
            raise OperationalError("SELECT 1", {}, Exception("connection refused"))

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


def test_unknown_route_uses_standard_error_envelope() -> None:
    response = client.get("/nonexistent-endpoint")

    assert response.status_code == 404
    body = response.json()
    assert body["code"] == "NOT_FOUND"
    assert isinstance(body["message"], str)
    assert body["details"] == {}
