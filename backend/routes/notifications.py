from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from core.security import get_current_user
from database import get_db
from models.user import User
from schemas.common import error_responses
from schemas.notification import (
    HeartbeatResponse,
    NotificationListResponse,
    NotificationReadResponse,
    ReadAllNotificationsResponse,
)
from services.notification_service import (
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
    record_heartbeat,
)

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=NotificationListResponse, responses=error_responses(401, 422))
def get_notifications(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationListResponse:
    """Return recent notifications and unread count for the authenticated user."""
    return list_notifications(db, current_user, limit=limit)


@router.post(
    "/{notif_id}/read",
    response_model=NotificationReadResponse,
    responses=error_responses(401, 403, 404),
)
def post_mark_notification_read(
    notif_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationReadResponse:
    """Mark a single notification as read."""
    return mark_notification_read(db, current_user, notif_id)


@router.post(
    "/read-all",
    response_model=ReadAllNotificationsResponse,
    responses=error_responses(401),
)
def post_mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReadAllNotificationsResponse:
    """Mark all unread notifications as read."""
    return mark_all_notifications_read(db, current_user)


@router.post("/heartbeat", response_model=HeartbeatResponse, responses=error_responses(401))
def post_heartbeat(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HeartbeatResponse:
    """Record client reachability heartbeat using server UTC time."""
    return record_heartbeat(db, current_user)
