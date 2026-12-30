from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

LiveStatus = Literal[
    "FREE",
    "IN_CLASS",
    "IN_MEETING",
    "CLOSING_SOON",
    "BUSY",
    "ON_LEAVE",
    "OFFLINE",
]
OverrideStatus = Literal["FREE", "BUSY", "AWAY", "ON_LEAVE"]
ExpiryRule = Literal[
    "15_MINS",
    "30_MINS",
    "1_HOUR",
    "UNTIL_NEXT_CLASS",
    "END_OF_DAY",
    "CUSTOM",
]
FacultySortOption = Literal["wait", "name", "status"]
QueueMode = Literal["OPEN", "CLOSING_SOON", "CLOSED"]


def _normalize_upper(value: object) -> object:
    if isinstance(value, str):
        return value.strip().upper()
    return value


def _strip_optional_text(value: object) -> object:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
    return value


class NextClassResponse(BaseModel):
    """Upcoming lecture or lab block shown on a faculty directory card."""

    title: str
    start_time: str
    room: str


class FacultyCardResponse(BaseModel):
    """Faculty card payload matching GET /api/faculty in docs/API_SPEC.md verbatim."""

    id: int
    full_name: str
    designation: str | None
    department: str
    cabin_number: str | None
    avatar_initials: str | None
    live_status: LiveStatus
    status_source: str
    status_subtitle: str
    override_expires_at: str | None
    override_reason: str | None
    queue_mode: str
    waiting_count: int
    walkin_count: int
    estimated_wait_mins: int
    next_free_estimate: str
    next_class: NextClassResponse | None
    open_slots_count: int
    current_student_joined: bool
    current_student_entry_id: int | None
    unresolved_empty_flags: int


class FacultyListResponse(BaseModel):
    """Response shape for GET /api/faculty."""

    faculty: list[FacultyCardResponse]
    server_time_utc: str


class TimetableBlockResponse(BaseModel):
    """Single recurring timetable block matching GET /api/faculty/{prof_id}/schedule."""

    id: int
    day_of_week: int
    start_time: str
    end_time: str
    block_type: str
    title: str
    room: str
    is_cancelled: bool
    cancel_reason: str | None
    live_state: str
    booked_slots_count: int


class FacultyScheduleResponse(BaseModel):
    """Response shape for GET /api/faculty/{prof_id}/schedule."""

    prof_id: int
    today_day_of_week: int
    blocks: list[TimetableBlockResponse]
    server_time_utc: str


class ManualOverrideRequest(BaseModel):
    """Payload for POST /api/faculty/me/override matching docs/API_SPEC.md."""

    status: OverrideStatus
    expiry_rule: ExpiryRule
    reason: str | None = Field(default=None, max_length=500)
    custom_expires_at: datetime | None = None

    @field_validator("status", "expiry_rule", mode="before")
    @classmethod
    def normalize_enums(cls, value: object) -> object:
        return _normalize_upper(value)

    @field_validator("reason", mode="before")
    @classmethod
    def clean_reason(cls, value: object) -> object:
        return _strip_optional_text(value)


class ManualOverrideResponse(BaseModel):
    """Response shape for POST /api/faculty/me/override."""

    professor: FacultyCardResponse
    cancelled_call_count: int
    server_time_utc: str


class QueueModeRequest(BaseModel):
    """Payload for PATCH /api/faculty/me/queue-mode matching docs/API_SPEC.md."""

    queue_mode: QueueMode

    @field_validator("queue_mode", mode="before")
    @classmethod
    def normalize_queue_mode(cls, value: object) -> object:
        return _normalize_upper(value)


class QueueModeResponse(BaseModel):
    """Response shape for PATCH /api/faculty/me/queue-mode."""

    professor: FacultyCardResponse
    server_time_utc: str


class PublicCabinResponse(BaseModel):
    """Unauthenticated door QR payload matching GET /api/public/cabin/{prof_id}."""

    prof_id: int
    full_name: str
    designation: str | None
    department: str
    cabin_number: str | None
    live_status: LiveStatus
    status_subtitle: str
    waiting_count: int
    estimated_wait_mins: int
    next_free_estimate: str
    campus_hours_label: str
    is_after_hours: bool
    privacy_note: str
    server_time_utc: str
