from typing import Any

from pydantic import BaseModel


class NotificationItemResponse(BaseModel):
    """Single bell-feed notification serialized from SCHEMA.sql table #8."""

    id: int
    user_id: int
    notif_type: str
    title: str
    body: str
    payload: dict[str, Any]
    is_read: bool
    created_at: str


class NotificationListResponse(BaseModel):
    """Response shape for GET /api/notifications."""

    notifications: list[NotificationItemResponse]
    unread_count: int
    server_time_utc: str


class NotificationReadResponse(BaseModel):
    """Response shape for POST /api/notifications/{notif_id}/read."""

    notification: NotificationItemResponse
    unread_count: int
    server_time_utc: str


class ReadAllNotificationsResponse(BaseModel):
    """Response shape for POST /api/notifications/read-all."""

    marked_count: int
    unread_count: int
    server_time_utc: str


class HeartbeatResponse(BaseModel):
    """Response shape for POST /api/notifications/heartbeat."""

    ok: bool
    last_heartbeat_at: str
    server_time_utc: str
