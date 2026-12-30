"""Notification feed, read-state updates, and client reachability heartbeat service."""

from datetime import datetime, timezone
import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from core.errors import SyncSpaceError
from models.system import Notification
from models.user import User
from schemas.notification import (
    HeartbeatResponse,
    NotificationItemResponse,
    NotificationListResponse,
    NotificationReadResponse,
    ReadAllNotificationsResponse,
)
from services.health_service import format_utc_timestamp
from services.housekeeping_service import ensure_utc

DEFAULT_NOTIFICATION_LIMIT = 50


def _resolve_utc_now(now_utc: datetime | None) -> datetime:
    return ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)


def _parse_payload(raw_json: str | None) -> dict[str, Any]:
    if not raw_json:
        return {}
    try:
        parsed = json.loads(raw_json)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _serialize_notification(row: Notification) -> NotificationItemResponse:
    return NotificationItemResponse(
        id=row.id,
        user_id=row.user_id,
        notif_type=row.notif_type,
        title=row.title,
        body=row.body,
        payload=_parse_payload(row.payload_json),
        is_read=row.is_read,
        created_at=format_utc_timestamp(ensure_utc(row.created_at)),
    )


def _count_unread(db: Session, user_id: int) -> int:
    count = db.execute(
        select(func.count(Notification.id)).where(
            Notification.user_id == user_id,
            Notification.is_read.is_(False),
        )
    ).scalar_one()
    return int(count)


def list_notifications(
    db: Session,
    user: User,
    limit: int = DEFAULT_NOTIFICATION_LIMIT,
    now_utc: datetime | None = None,
) -> NotificationListResponse:
    """Return recent notifications for the signed-in user newest first."""
    reference_utc = _resolve_utc_now(now_utc)
    rows = db.execute(
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
    ).scalars().all()
    return NotificationListResponse(
        notifications=[_serialize_notification(row) for row in rows],
        unread_count=_count_unread(db, user.id),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def mark_notification_read(
    db: Session,
    user: User,
    notif_id: int,
    now_utc: datetime | None = None,
) -> NotificationReadResponse:
    """Mark one notification belonging to the signed-in user as read."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Row lock serializes concurrent mark-read taps across multiple browser tabs.
    notif = db.execute(
        select(Notification).where(Notification.id == notif_id).with_for_update()
    ).scalar_one_or_none()
    if notif is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message="Notification not found.",
        )
    if notif.user_id != user.id:
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="You can only mark your own notifications as read.",
        )
    if not notif.is_read:
        notif.is_read = True
        db.commit()
        db.refresh(notif)
    return NotificationReadResponse(
        notification=_serialize_notification(notif),
        unread_count=_count_unread(db, user.id),
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def mark_all_notifications_read(
    db: Session,
    user: User,
    now_utc: datetime | None = None,
) -> ReadAllNotificationsResponse:
    """Mark all unread notifications for the signed-in user as read atomically."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock unread rows so a parallel notification fetch observes consistent unread counts.
    unread_rows = db.execute(
        select(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .with_for_update()
    ).scalars().all()
    for row in unread_rows:
        row.is_read = True
    if unread_rows:
        db.commit()
    return ReadAllNotificationsResponse(
        marked_count=len(unread_rows),
        unread_count=0,
        server_time_utc=format_utc_timestamp(reference_utc),
    )


def record_heartbeat(
    db: Session,
    user: User,
    now_utc: datetime | None = None,
) -> HeartbeatResponse:
    """Update last_heartbeat_at on server UTC so dropped tabs are detected quickly."""
    reference_utc = _resolve_utc_now(now_utc)
    # Why: Lock user row so concurrent heartbeat pings do not race with profile updates.
    locked_user = db.execute(
        select(User).where(User.id == user.id).with_for_update()
    ).scalar_one()
    locked_user.last_heartbeat_at = reference_utc
    db.commit()
    stamp = format_utc_timestamp(reference_utc)
    return HeartbeatResponse(
        ok=True,
        last_heartbeat_at=stamp,
        server_time_utc=stamp,
    )
