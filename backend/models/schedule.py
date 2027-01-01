from datetime import date, datetime, time, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Timetable(Base):
    """Weekly recurring lectures, labs, and office hours (SCHEMA.sql #2)."""

    __tablename__ = "timetables"
    __table_args__ = (
        CheckConstraint("day_of_week BETWEEN 0 AND 6", name="ck_timetables_day_of_week"),
        CheckConstraint(
            "block_type IN ('LECTURE', 'LAB', 'OFFICE_HOURS')",
            name="ck_timetables_block_type",
        ),
        # Why: Ensures timetable intervals can never be inverted or zero-length.
        CheckConstraint("end_time > start_time", name="ck_timetables_time_range"),
        Index("idx_timetables_prof_day", "prof_id", "day_of_week"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    prof_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    day_of_week: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    block_type: Mapped[str] = mapped_column(String(20), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    room: Mapped[str] = mapped_column(String(60), nullable=False)
    is_cancelled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    cancel_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )


class StatusOverride(Base):
    """Timed faculty status overrides and admin emergency leaves (SCHEMA.sql #3)."""

    __tablename__ = "status_overrides"
    __table_args__ = (
        CheckConstraint(
            "status IN ('FREE', 'BUSY', 'AWAY', 'ON_LEAVE')",
            name="ck_status_overrides_status",
        ),
        CheckConstraint(
            "expiry_rule IN ('15_MINS', '30_MINS', '1_HOUR', 'UNTIL_NEXT_CLASS', 'END_OF_DAY', 'CUSTOM')",
            name="ck_status_overrides_expiry_rule",
        ),
        CheckConstraint(
            "set_by_role IN ('PROFESSOR', 'ADMIN')",
            name="ck_status_overrides_set_by_role",
        ),
        Index("idx_status_overrides_active", "prof_id", "is_active", "expires_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    prof_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    expiry_rule: Mapped[str] = mapped_column(String(25), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    set_by_user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    set_by_role: Mapped[str] = mapped_column(String(20), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )
    # Why: Mandatory expiry timestamp prevents manual statuses from getting stuck forever.
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class WeeklySlot(Base):
    """Scheduled future office-hour slots with atomic uniqueness (SCHEMA.sql #5)."""

    __tablename__ = "weekly_slots"
    __table_args__ = (
        # Why: Guarantees zero double-booking for a professor at the same date and start time
        # even if two booking requests hit different API workers simultaneously.
        UniqueConstraint("prof_id", "slot_date", "start_time", name="uq_weekly_slots_prof_time"),
        CheckConstraint(
            "status IN ('OPEN', 'BOOKED', 'CANCELLED_BY_FACULTY', 'CANCELLED_BY_STUDENT')",
            name="ck_weekly_slots_status",
        ),
        CheckConstraint(
            "purpose IS NULL OR purpose IN ('SIGNATURE', 'DOUBT', 'PROJECT_REVIEW', 'GRADE_QUERY', 'OTHER')",
            name="ck_weekly_slots_purpose",
        ),
        CheckConstraint("group_size BETWEEN 1 AND 8", name="ck_weekly_slots_group_size"),
        CheckConstraint("end_time > start_time", name="ck_weekly_slots_time_range"),
        Index("idx_slots_prof_date", "prof_id", "slot_date"),
        Index("idx_slots_student", "booked_by_student_id", "slot_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    prof_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    slot_date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="OPEN",
        server_default="OPEN",
    )
    booked_by_student_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    purpose: Mapped[str | None] = mapped_column(String(30), nullable=True)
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
    cancel_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    booked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )
