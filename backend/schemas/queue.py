from typing import Literal

from pydantic import BaseModel, Field, field_validator

from schemas.faculty import FacultyCardResponse

PurposeType = Literal["SIGNATURE", "DOUBT", "PROJECT_REVIEW", "GRADE_QUERY", "OTHER"]
QueueStatus = Literal[
    "WAITING",
    "CALLED",
    "ON_THE_WAY",
    "IN_MEETING",
    "PAUSED",
    "COMPLETED",
    "NO_SHOW",
    "CANCELLED",
    "UNREACHABLE",
]
WalkInPlacement = Literal["END", "NEXT", "START_NOW"]


def _normalize_upper(value: object) -> object:
    if isinstance(value, str):
        return value.strip().upper()
    return value


def _strip_optional_text(value: object) -> object:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
    return value


def _clean_teammates(values: list[str]) -> list[str]:
    cleaned: list[str] = []
    for item in values:
        name = item.strip()
        if name:
            cleaned.append(name[:120])
    return cleaned


class JoinQueueRequest(BaseModel):
    """Payload for POST /api/queues/join matching docs/API_SPEC.md verbatim."""

    prof_id: int = Field(gt=0)
    purpose: PurposeType
    purpose_note: str | None = Field(default=None, max_length=240)
    group_size: int = Field(default=1, ge=1, le=8)
    teammates: list[str] = Field(default_factory=list, max_length=7)

    @field_validator("purpose", mode="before")
    @classmethod
    def normalize_purpose(cls, value: object) -> object:
        return _normalize_upper(value)

    @field_validator("purpose_note", mode="before")
    @classmethod
    def clean_note(cls, value: object) -> object:
        return _strip_optional_text(value)

    @field_validator("teammates")
    @classmethod
    def clean_teammate_names(cls, values: list[str]) -> list[str]:
        return _clean_teammates(values)


class EndMeetingRequest(BaseModel):
    """Payload for POST /api/queues/{entry_id}/end-meeting."""

    call_next: bool = False


class ReorderQueueRequest(BaseModel):
    """Payload for PATCH /api/queues/professor/me/reorder."""

    ordered_entry_ids: list[int] = Field(min_length=1)
    priority_note: str | None = Field(default=None, max_length=160)

    @field_validator("priority_note", mode="before")
    @classmethod
    def clean_priority_note(cls, value: object) -> object:
        return _strip_optional_text(value)


class WalkInRequest(BaseModel):
    """Payload for POST /api/queues/professor/me/walk-in."""

    walkin_name: str = Field(min_length=1, max_length=120)
    walkin_roll: str | None = Field(default=None, max_length=50)
    purpose: PurposeType
    purpose_note: str | None = Field(default=None, max_length=240)
    group_size: int = Field(default=1, ge=1, le=8)
    placement: WalkInPlacement = "END"

    @field_validator("walkin_name")
    @classmethod
    def clean_walkin_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("walkin_name must not be blank.")
        return cleaned

    @field_validator("walkin_roll", "purpose_note", mode="before")
    @classmethod
    def clean_optional_fields(cls, value: object) -> object:
        return _strip_optional_text(value)

    @field_validator("purpose", "placement", mode="before")
    @classmethod
    def normalize_enums(cls, value: object) -> object:
        return _normalize_upper(value)


class QueueEntryResponse(BaseModel):
    """Shared queue entry payload matching docs/API_SPEC.md Section 5 verbatim."""

    id: int
    prof_id: int
    professor_name: str
    professor_cabin: str | None
    professor_status: str
    student_id: int | None
    student_name: str
    student_roll: str | None
    is_walkin: bool
    purpose: PurposeType
    purpose_note: str | None
    group_size: int
    teammates: list[str]
    status: QueueStatus
    position: int
    total_waiting: int
    estimated_wait_mins: int
    priority_note: str | None
    is_student_reachable: bool
    created_at: str
    called_at: str | None
    accept_expires_at: str | None
    accepted_at: str | None
    arrival_expires_at: str | None
    meeting_started_at: str | None
    completed_at: str | None


class JoinQueueResponse(BaseModel):
    """Response shape for POST /api/queues/join."""

    entry: QueueEntryResponse
    was_duplicate_ignored: bool
    server_time_utc: str


class QueueActionResponse(BaseModel):
    """Standard single-entry response for leave/pause/resume/call/decline/walk-in/etc."""

    entry: QueueEntryResponse
    server_time_utc: str


class AcceptQueueResponse(BaseModel):
    """Response shape for POST /api/queues/{entry_id}/accept."""

    entry: QueueEntryResponse
    auto_paused_count: int
    server_time_utc: str


class EndMeetingResponse(BaseModel):
    """Response shape for POST /api/queues/{entry_id}/end-meeting."""

    completed_entry: QueueEntryResponse
    next_called_entry: QueueEntryResponse | None
    server_time_utc: str


class StudentQueuesResponse(BaseModel):
    """Response shape for GET /api/queues/mine."""

    active_entries: list[QueueEntryResponse]
    paused_entries: list[QueueEntryResponse]
    active_count: int
    max_active_queues: int
    urgent_call: QueueEntryResponse | None
    active_session: QueueEntryResponse | None
    cooldown_until: str | None
    server_time_utc: str


class ClassCollisionWarning(BaseModel):
    """Pre-class warning returned when a lecture/lab starts within 5 minutes."""

    title: str
    start_time: str
    room: str
    minutes_until_start: int


class ProfessorQueueResponse(BaseModel):
    """Response shape for GET /api/queues/professor/me and reorder."""

    professor: FacultyCardResponse
    active_meeting: QueueEntryResponse | None
    called_or_on_the_way: QueueEntryResponse | None
    waiting_entries: list[QueueEntryResponse]
    paused_entries: list[QueueEntryResponse]
    zombie_nudge_active: bool
    class_collision_warning: ClassCollisionWarning | None
    server_time_utc: str
