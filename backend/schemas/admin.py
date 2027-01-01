from datetime import time
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

LeaveDuration = Literal[
    "15_MINS",
    "30_MINS",
    "1_HOUR",
    "UNTIL_NEXT_CLASS",
    "END_OF_DAY",
]
TimetableBlockType = Literal["LECTURE", "LAB", "OFFICE_HOURS"]


def _require_non_blank(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be blank.")
    return cleaned


def _normalize_upper(value: object) -> object:
    if isinstance(value, str):
        return value.strip().upper()
    return value


class AdminLeaveRequest(BaseModel):
    """Payload for POST /api/admin/faculty/{prof_id}/leave."""

    reason: str = Field(min_length=1, max_length=500)
    duration: LeaveDuration = "END_OF_DAY"

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        return _require_non_blank(value, "reason")

    @field_validator("duration", mode="before")
    @classmethod
    def normalize_duration(cls, value: object) -> object:
        return _normalize_upper(value)


class AdminResetQueueRequest(BaseModel):
    """Payload for POST /api/admin/faculty/{prof_id}/reset-queue."""

    reason: str = Field(min_length=1, max_length=500)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        return _require_non_blank(value, "reason")


class BulkTimetableBlockItem(BaseModel):
    """Single block inside POST /api/admin/timetables/bulk."""

    prof_email: EmailStr
    day_of_week: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    block_type: TimetableBlockType
    title: str = Field(min_length=1, max_length=120)
    room: str = Field(min_length=1, max_length=60)

    @field_validator("block_type", mode="before")
    @classmethod
    def normalize_block_type(cls, value: object) -> object:
        return _normalize_upper(value)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        return _require_non_blank(value, "title")

    @field_validator("room")
    @classmethod
    def clean_room(cls, value: str) -> str:
        return _require_non_blank(value, "room")

    @model_validator(mode="after")
    def validate_time_order(self) -> "BulkTimetableBlockItem":
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be strictly after start_time.")
        return self


class BulkTimetableRequest(BaseModel):
    """Payload for POST /api/admin/timetables/bulk."""

    blocks: list[BulkTimetableBlockItem] = Field(min_length=1)
    validate_only: bool = False


class TimetableConflictItem(BaseModel):
    """Conflict report entry returned by bulk timetable validation."""

    index: int
    prof_email: str
    day_of_week: int
    start_time: str
    end_time: str
    room: str
    reason: str
    message: str


class BulkTimetableResponse(BaseModel):
    """Response shape for POST /api/admin/timetables/bulk."""

    valid: bool
    conflicts: list[TimetableConflictItem]
    inserted_count: int
    server_time_utc: str


class AdminBanStudentRequest(BaseModel):
    """Payload for POST /api/admin/students/{student_id}/ban."""

    duration_hours: int = Field(ge=1, le=720)
    reason: str = Field(min_length=1, max_length=500)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        return _require_non_blank(value, "reason")


class PendingFacultyItem(BaseModel):
    """Faculty record awaiting or exiting Department Admin verification."""

    id: int
    full_name: str
    email: str
    department: str
    roll_or_faculty_id: str
    designation: str | None
    cabin_number: str | None
    approval_status: str
    created_at: str


class AdminFacultyItem(BaseModel):
    """Live faculty summary shown in GET /api/admin/overview."""

    id: int
    full_name: str
    email: str
    designation: str | None
    department: str
    cabin_number: str | None
    approval_status: str
    live_status: str
    status_subtitle: str
    queue_mode: str
    waiting_count: int
    active_meeting_entry_id: int | None
    active_meeting_duration_mins: int | None
    is_zombie_warning: bool


class AdminLogItem(BaseModel):
    """Audit trail row from admin_logs."""

    id: int
    admin_id: int | None
    admin_name: str | None
    action_type: str
    target_user_id: int | None
    target_user_name: str | None
    details: str
    created_at: str


class AdminOverviewResponse(BaseModel):
    """Response shape for GET /api/admin/overview."""

    pending_faculty: list[PendingFacultyItem]
    faculty: list[AdminFacultyItem]
    recent_logs: list[AdminLogItem]
    server_time_utc: str


class AdminFacultyDecisionResponse(BaseModel):
    """Response shape for faculty approve/reject actions."""

    professor: PendingFacultyItem
    server_time_utc: str


class AdminLeaveResponse(BaseModel):
    """Response shape for POST /api/admin/faculty/{prof_id}/leave."""

    prof_id: int
    live_status: str
    expires_at: str
    cancelled_slots_count: int
    drained_queue_count: int
    notified_students_count: int
    server_time_utc: str


class AdminResetQueueResponse(BaseModel):
    """Response shape for POST /api/admin/faculty/{prof_id}/reset-queue."""

    prof_id: int
    closed_entries_count: int
    remaining_waiting_count: int
    server_time_utc: str


class FlaggedStudentItem(BaseModel):
    """Student abuse/cooldown summary for GET /api/admin/flagged-students."""

    id: int
    full_name: str
    email: str
    department: str
    roll_or_faculty_id: str
    consecutive_misses: int
    recent_spam_actions: int
    cooldown_until: str | None
    banned_until: str | None
    ban_reason: str | None


class FlaggedStudentsResponse(BaseModel):
    """Response shape for GET /api/admin/flagged-students."""

    students: list[FlaggedStudentItem]
    server_time_utc: str


class AdminStudentModerationResponse(BaseModel):
    """Response shape for student ban/unban endpoints."""

    student: FlaggedStudentItem
    drained_queue_count: int
    server_time_utc: str


class DepartmentSettingsResponse(BaseModel):
    """Response shape for GET/PATCH /api/admin/settings."""

    department: str
    default_hours_start: str
    default_hours_end: str
    max_active_queues_per_student: int
    missed_turn_cooldown_mins: int
    spam_window_mins: int
    spam_max_actions: int
    override_audit_alerts: bool
    updated_at: str
    server_time_utc: str


class UpdateDepartmentSettingsRequest(BaseModel):
    """Optional-field PATCH payload for /api/admin/settings."""

    default_hours_start: time | None = None
    default_hours_end: time | None = None
    max_active_queues_per_student: int | None = Field(default=None, ge=1, le=10)
    missed_turn_cooldown_mins: int | None = Field(default=None, ge=1, le=1440)
    spam_window_mins: int | None = Field(default=None, ge=1, le=60)
    spam_max_actions: int | None = Field(default=None, ge=1, le=100)
    override_audit_alerts: bool | None = None


class DemoResetCounts(BaseModel):
    """Row counts present immediately after restoring default demo seed data."""

    students: int
    faculty: int
    admins: int
    queue_entries: int
    weekly_slots: int


class DemoResetResponse(BaseModel):
    """Response shape for POST /api/admin/reset-demo."""

    status: Literal["reset_complete"]
    message: str
    counts: DemoResetCounts
    server_time_utc: str
