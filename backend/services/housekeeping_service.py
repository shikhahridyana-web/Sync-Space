"""Lazy housekeeping and UTC/campus-timezone utilities for SyncSpace.

Render Free Tier has no always-on worker, so expired rows are swept lazily at the
start of faculty and queue operations using indexed queries.
"""

from datetime import datetime, timedelta, timezone, tzinfo
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.config import settings
from models.schedule import StatusOverride


def ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes (e.g. from SQLite) to timezone-aware UTC."""
    # Why: SQLite strips tzinfo on DateTime(timezone=True) columns; normalizing before
    # comparisons guarantees identical expiry behavior across tests and Neon PostgreSQL.
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_campus_tz() -> tzinfo:
    """Resolve configured campus timezone with a Windows-safe Asia/Kolkata fallback."""
    try:
        return ZoneInfo(settings.CAMPUS_TIMEZONE)
    except ZoneInfoNotFoundError:
        if settings.CAMPUS_TIMEZONE == "Asia/Kolkata":
            return timezone(timedelta(hours=5, minutes=30))
        return timezone.utc


def expire_stale_overrides(
    db: Session,
    now_utc: datetime,
    prof_id: int | None = None,
) -> int:
    """Deactivate active status overrides whose server UTC expiry has passed."""
    # Why: Lazy cleanup guarantees manual overrides never remain stuck forever even
    # after a server sleep or missed background job on free-tier hosting.
    reference_utc = ensure_utc(now_utc)
    stmt = select(StatusOverride).where(
        StatusOverride.is_active.is_(True),
        StatusOverride.expires_at <= reference_utc,
    )
    if prof_id is not None:
        stmt = stmt.where(StatusOverride.prof_id == prof_id)

    expired_rows = db.execute(stmt).scalars().all()
    for override in expired_rows:
        override.is_active = False

    if expired_rows:
        db.flush()
    return len(expired_rows)


def run_lazy_housekeeping(
    db: Session,
    now_utc: datetime | None = None,
    prof_id: int | None = None,
) -> int:
    """Run lightweight lazy sweeps before serving live status or override updates."""
    reference_utc = ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)
    expired_overrides = expire_stale_overrides(db, reference_utc, prof_id=prof_id)
    if expired_overrides:
        db.commit()
    return expired_overrides
