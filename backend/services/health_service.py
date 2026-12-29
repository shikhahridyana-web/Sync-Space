from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from core.errors import SyncSpaceError
from schemas.health import HealthResponse


def format_utc_timestamp(dt: datetime) -> str:
    """Format a datetime as strict ISO-8601 UTC ending in 'Z' per API_SPEC.md."""
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def check_database_health(db: Session) -> HealthResponse:
    """Verify Neon PostgreSQL connectivity using a lightweight SELECT 1 probe."""
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        # Why: Return HTTP 503 so uptime checks and judges see a clean outage signal.
        raise SyncSpaceError(
            status_code=503,
            code="DATABASE_UNAVAILABLE",
            message="Unable to reach the database. Please try again shortly.",
        ) from exc

    return HealthResponse(
        status="ok",
        database="connected",
        server_time_utc=format_utc_timestamp(datetime.now(timezone.utc)),
    )
