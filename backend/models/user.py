from datetime import datetime, time, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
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


class User(Base):
    """Account record for Students, Professors, and Department Admins (SCHEMA.sql #1)."""

    __tablename__ = "users"
    __table_args__ = (
        # Why: Database-level CHECK constraints block corrupted role or status values even
        # if a future script or migration bypasses Pydantic validation.
        CheckConstraint("role IN ('STUDENT', 'PROFESSOR', 'ADMIN')", name="ck_users_role"),
        CheckConstraint(
            "approval_status IN ('APPROVED', 'PENDING', 'REJECTED')",
            name="ck_users_approval_status",
        ),
        CheckConstraint(
            "queue_mode IN ('OPEN', 'CLOSING_SOON', 'CLOSED')",
            name="ck_users_queue_mode",
        ),
        CheckConstraint(
            "door_qr_detail_level IN ('MINIMAL', 'STANDARD')",
            name="ck_users_door_qr_detail_level",
        ),
        CheckConstraint(
            "theme_preference IN ('light', 'dark')",
            name="ck_users_theme_preference",
        ),
        Index("idx_users_role_dept", "role", "department"),
        Index("idx_users_approval", "role", "approval_status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    # Why: UNIQUE email prevents duplicate accounts during concurrent registration requests.
    email: Mapped[str] = mapped_column(String(180), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    department: Mapped[str] = mapped_column(
        String(80),
        nullable=False,
        default="Computer Science & Engineering",
        server_default="Computer Science & Engineering",
    )
    roll_or_faculty_id: Mapped[str] = mapped_column(String(50), nullable=False)
    academic_year: Mapped[str | None] = mapped_column(String(30), nullable=True)
    designation: Mapped[str | None] = mapped_column(String(80), nullable=True)
    cabin_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    avatar_initials: Mapped[str | None] = mapped_column(String(4), nullable=True)
    profile_completed: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )

    # Anti-impersonation: faculty accounts stay PENDING until Department Admin approves.
    approval_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="APPROVED",
        server_default="APPROVED",
    )

    # Student abuse and fairness guardrails.
    consecutive_misses: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    cooldown_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    banned_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ban_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Faculty live controls and privacy settings.
    queue_mode: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="OPEN",
        server_default="OPEN",
    )
    campus_hours_start: Mapped[time] = mapped_column(
        Time,
        nullable=False,
        default=time(8, 30, 0),
        server_default="08:30:00",
    )
    campus_hours_end: Mapped[time] = mapped_column(
        Time,
        nullable=False,
        default=time(18, 0, 0),
        server_default="18:00:00",
    )
    campus_only_visibility: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    door_qr_detail_level: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="STANDARD",
        server_default="STANDARD",
    )
    accept_window_sec: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=120,
        server_default=text("120"),
    )
    arrival_window_sec: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=240,
        server_default=text("240"),
    )
    zombie_nudge_mins: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=25,
        server_default=text("25"),
    )

    # Shared preferences and reachability tracking.
    push_enabled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    backup_alerts_enabled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    theme_preference: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
        default="light",
        server_default="light",
    )
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )

    @property
    def is_approved(self) -> bool:
        """Read-only helper mirroring SCHEMA.sql `approval_status == 'APPROVED'`."""
        return self.approval_status == "APPROVED"
