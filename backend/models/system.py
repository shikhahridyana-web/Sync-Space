from datetime import datetime, time, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Time,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Notification(Base):
    """In-app bell feed for call-ins, leaves, slot cancellations, and nudges (SCHEMA.sql #8)."""

    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint(
            "notif_type IN ("
            "'CALL_IN', 'CALL_CANCELLED', 'QUEUE_REORDERED', 'QUEUE_DELAY', "
            "'SLOT_CANCELLED', 'LEAVE_ALERT', 'ZOMBIE_NUDGE', 'CLASS_COLLISION', "
            "'CABIN_CHECKIN', 'ACCOUNT_RESTRICTION', 'GENERAL'"
            ")",
            name="ck_notifications_notif_type",
        ),
        Index(
            "idx_notifications_user_unread",
            "user_id",
            "is_read",
            text("created_at DESC"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    notif_type: Mapped[str] = mapped_column(String(35), nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    payload_json: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="{}",
        server_default="{}",
    )
    is_read: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )


class DepartmentSettings(Base):
    """Admin-configurable working hours, queue caps, and rate-limit defaults (SCHEMA.sql #9)."""

    __tablename__ = "department_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Why: One authoritative configuration row per department avoids conflicting cap rules.
    department: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    default_hours_start: Mapped[time] = mapped_column(
        Time,
        nullable=False,
        default=time(8, 30, 0),
        server_default="08:30:00",
    )
    default_hours_end: Mapped[time] = mapped_column(
        Time,
        nullable=False,
        default=time(18, 0, 0),
        server_default="18:00:00",
    )
    max_active_queues_per_student: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=2,
        server_default=text("2"),
    )
    missed_turn_cooldown_mins: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=15,
        server_default=text("15"),
    )
    spam_window_mins: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=5,
        server_default=text("5"),
    )
    spam_max_actions: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=6,
        server_default=text("6"),
    )
    override_audit_alerts: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
        server_default=func.now(),
    )


class AdminLog(Base):
    """Immutable audit trail for approvals, emergency leaves, resets, and bans (SCHEMA.sql #10)."""

    __tablename__ = "admin_logs"
    __table_args__ = (
        Index("idx_admin_logs_created", text("created_at DESC")),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    admin_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action_type: Mapped[str] = mapped_column(String(40), nullable=False)
    target_user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    details: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )
