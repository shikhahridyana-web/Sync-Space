from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from database import Base

ACTIVE_QUEUE_STATUS_FILTER = (
    "student_id IS NOT NULL "
    "AND status IN ('WAITING', 'CALLED', 'ON_THE_WAY', 'IN_MEETING', 'PAUSED')"
)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class QueueEntry(Base):
    """Live office-hour queue ticket or walk-in guest entry (SCHEMA.sql #4)."""

    __tablename__ = "queue_entries"
    __table_args__ = (
        CheckConstraint(
            "purpose IN ('SIGNATURE', 'DOUBT', 'PROJECT_REVIEW', 'GRADE_QUERY', 'OTHER')",
            name="ck_queue_entries_purpose",
        ),
        CheckConstraint("group_size BETWEEN 1 AND 8", name="ck_queue_entries_group_size"),
        CheckConstraint(
            "status IN ("
            "'WAITING', 'CALLED', 'ON_THE_WAY', 'IN_MEETING', "
            "'PAUSED', 'COMPLETED', 'NO_SHOW', 'CANCELLED', 'UNREACHABLE'"
            ")",
            name="ck_queue_entries_status",
        ),
        Index("idx_queue_prof_status_pos", "prof_id", "status", "position"),
        Index("idx_queue_student_status", "student_id", "status"),
        # Why: Partial unique index acts as a DB-level idempotency lock so one student
        # cannot hold two active spots in the same professor's queue on double-taps.
        Index(
            "uq_active_student_prof_queue",
            "prof_id",
            "student_id",
            unique=True,
            postgresql_where=text(ACTIVE_QUEUE_STATUS_FILTER),
            sqlite_where=text(ACTIVE_QUEUE_STATUS_FILTER),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    prof_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    # NULL for Walk-In Guests who do not have a SyncSpace account.
    student_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
    )
    is_walkin: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    walkin_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    walkin_roll: Mapped[str | None] = mapped_column(String(50), nullable=True)
    purpose: Mapped[str] = mapped_column(String(30), nullable=False)
    purpose_note: Mapped[str | None] = mapped_column(String(240), nullable=True)
    group_size: Mapped[int] = mapped_column(
        SmallInteger,
        nullable=False,
        default=1,
        server_default=text("1"),
    )
    teammates_json: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="[]",
        server_default="[]",
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="WAITING",
        server_default="WAITING",
    )
    position: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default=text("1"),
    )
    priority_note: Mapped[str | None] = mapped_column(String(160), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )
    called_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accept_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    arrival_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    meeting_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CabinFlag(Base):
    """Student 'Cabin Empty?' presence verification reports (SCHEMA.sql #6)."""

    __tablename__ = "cabin_flags"
    __table_args__ = (
        CheckConstraint(
            "resolution IS NULL OR resolution IN ('CONFIRMED_HERE', 'SET_AWAY')",
            name="ck_cabin_flags_resolution",
        ),
        Index("idx_cabin_flags_prof_open", "prof_id", "resolved_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    prof_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolution: Mapped[str | None] = mapped_column(String(20), nullable=True)


class QueueActionLog(Base):
    """Join/Leave audit rows used by the anti-spam rate limiter (SCHEMA.sql #7)."""

    __tablename__ = "queue_action_logs"
    __table_args__ = (
        CheckConstraint("action IN ('JOIN', 'LEAVE')", name="ck_queue_action_logs_action"),
        Index("idx_queue_logs_rate", "student_id", "prof_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    prof_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    action: Mapped[str] = mapped_column(String(15), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )
