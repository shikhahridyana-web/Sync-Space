from typing import Literal

from pydantic import BaseModel, Field, field_validator

from schemas.queue import (
    PurposeType,
    _clean_teammates,
    _normalize_upper,
    _strip_optional_text,
)

SlotStatus = Literal[
    "OPEN",
    "BOOKED",
    "CANCELLED_BY_FACULTY",
    "CANCELLED_BY_STUDENT",
]


class BookSlotRequest(BaseModel):
    """Payload for POST /api/slots/{slot_id}/book matching docs/API_SPEC.md."""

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


class CancelSlotRequest(BaseModel):
    """Payload for POST /api/slots/{slot_id}/cancel matching docs/API_SPEC.md."""

    reason: str | None = Field(default=None, max_length=500)

    @field_validator("reason", mode="before")
    @classmethod
    def clean_reason(cls, value: object) -> object:
        return _strip_optional_text(value)


class WeeklySlotResponse(BaseModel):
    """Slot item matching GET /api/slots/faculty/{prof_id} in docs/API_SPEC.md."""

    id: int
    prof_id: int
    professor_name: str
    professor_cabin: str | None
    slot_date: str
    start_time: str
    end_time: str
    status: SlotStatus
    is_booked_by_me: bool
    has_my_conflict: bool
    conflict_details: str | None
    booked_student_name: str | None
    purpose: PurposeType | None
    group_size: int


class StudentBookingResponse(WeeklySlotResponse):
    """Slot item with cancel_reason for /api/slots/mine and slot action responses."""

    cancel_reason: str | None = None


class FacultySlotsListResponse(BaseModel):
    """Response shape for GET /api/slots/faculty/{prof_id}."""

    prof_id: int
    slots: list[WeeklySlotResponse]
    server_time_utc: str


class StudentBookingsListResponse(BaseModel):
    """Response shape for GET /api/slots/mine."""

    bookings: list[StudentBookingResponse]
    server_time_utc: str


class SlotActionResponse(BaseModel):
    """Response shape for POST /api/slots/{slot_id}/book and /cancel."""

    slot: StudentBookingResponse
    server_time_utc: str
