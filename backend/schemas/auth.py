from datetime import time
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

PublicRegistrationRole = Literal["STUDENT", "PROFESSOR"]
DemoLoginRole = Literal[
    "STUDENT",
    "PROFESSOR",
    "ADMIN",
    "PENDING_PROFESSOR",
    "RESTRICTED_STUDENT",
]
ThemePreference = Literal["light", "dark"]
DoorQrDetailLevel = Literal["MINIMAL", "STANDARD"]


def _normalize_role_value(value: object) -> object:
    if isinstance(value, str):
        return value.strip().upper()
    return value


def _normalize_lower(value: object) -> object:
    if isinstance(value, str):
        return value.strip().lower()
    return value


def _normalize_email_value(value: EmailStr) -> str:
    return str(value).strip().lower()


def _strip_text(value: object) -> object:
    if isinstance(value, str):
        return value.strip()
    return value


def _strip_optional_text(value: object) -> object:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
    return value


class RegisterRequest(BaseModel):
    """Payload for POST /api/auth/register matching docs/API_SPEC.md."""

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=72)
    # Why: Restricting self-registration to STUDENT/PROFESSOR blocks privilege escalation to ADMIN.
    role: PublicRegistrationRole
    department: str = Field(default="Computer Science & Engineering", min_length=2, max_length=80)
    roll_or_faculty_id: str = Field(min_length=2, max_length=50)
    academic_year: str | None = Field(default=None, max_length=30)
    designation: str | None = Field(default=None, max_length=80)
    cabin_number: str | None = Field(default=None, max_length=40)

    @field_validator("role", mode="before")
    @classmethod
    def normalize_role(cls, value: object) -> object:
        return _normalize_role_value(value)

    @field_validator("full_name", "department", "roll_or_faculty_id", mode="before")
    @classmethod
    def strip_required_strings(cls, value: object) -> object:
        return _strip_text(value)

    @field_validator("academic_year", "designation", "cabin_number", mode="before")
    @classmethod
    def strip_optional_strings(cls, value: object) -> object:
        return _strip_optional_text(value)

    @field_validator("email", mode="after")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return _normalize_email_value(value)

    @field_validator("password", mode="after")
    @classmethod
    def check_bcrypt_byte_limit(cls, value: str) -> str:
        # Why: bcrypt only supports passwords up to 72 UTF-8 bytes; rejecting longer inputs
        # prevents silent truncation or runtime errors on multi-byte characters.
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 bytes.")
        return value


class LoginRequest(BaseModel):
    """Payload for POST /api/auth/login."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=72)

    @field_validator("email", mode="after")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return _normalize_email_value(value)


class DemoLoginRequest(BaseModel):
    """Payload for POST /api/auth/demo-login supporting lowercase and contract uppercase roles."""

    role: DemoLoginRole

    @field_validator("role", mode="before")
    @classmethod
    def normalize_role(cls, value: object) -> object:
        return _normalize_role_value(value)


class UserPublicResponse(BaseModel):
    """Safe serialized user profile matching API_SPEC.md verbatim (excludes password_hash)."""

    id: int
    full_name: str
    email: str
    role: str
    department: str
    roll_or_faculty_id: str
    academic_year: str | None
    designation: str | None
    cabin_number: str | None
    avatar_initials: str | None
    profile_completed: bool
    approval_status: str
    consecutive_misses: int
    cooldown_until: str | None
    banned_until: str | None
    ban_reason: str | None
    queue_mode: str
    campus_hours_start: str
    campus_hours_end: str
    campus_only_visibility: bool
    door_qr_detail_level: str
    push_enabled: bool
    backup_alerts_enabled: bool
    theme_preference: str


class AuthTokenResponse(BaseModel):
    """Response shape for /api/auth/register, /api/auth/login, and /api/auth/demo-login."""

    access_token: str
    token_type: str = "bearer"
    user: UserPublicResponse
    server_time_utc: str


class AuthMeResponse(BaseModel):
    """Response shape for GET /api/auth/me."""

    user: UserPublicResponse
    unread_notifications: int
    server_time_utc: str


class UserProfileResponse(BaseModel):
    """Response shape for PATCH /api/auth/profile and /api/auth/preferences."""

    user: UserPublicResponse
    server_time_utc: str


class UpdateProfileRequest(BaseModel):
    """Payload for PATCH /api/auth/profile matching docs/API_SPEC.md Screen A2."""

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    roll_or_faculty_id: str | None = Field(default=None, min_length=2, max_length=50)
    department: str | None = Field(default=None, min_length=2, max_length=80)
    academic_year: str | None = Field(default=None, max_length=30)
    designation: str | None = Field(default=None, max_length=80)
    cabin_number: str | None = Field(default=None, max_length=40)
    push_enabled: bool | None = None

    @field_validator("full_name", "roll_or_faculty_id", "department", mode="before")
    @classmethod
    def strip_required_fields(cls, value: object) -> object:
        return _strip_text(value)

    @field_validator("academic_year", "designation", "cabin_number", mode="before")
    @classmethod
    def strip_optional_fields(cls, value: object) -> object:
        return _strip_optional_text(value)


class UpdatePreferencesRequest(BaseModel):
    """Optional-field payload for PATCH /api/auth/preferences (S9, P7, AD3)."""

    theme_preference: ThemePreference | None = None
    push_enabled: bool | None = None
    backup_alerts_enabled: bool | None = None
    campus_hours_start: time | None = None
    campus_hours_end: time | None = None
    campus_only_visibility: bool | None = None
    door_qr_detail_level: DoorQrDetailLevel | None = None
    accept_window_sec: int | None = Field(default=None, ge=15, le=900)
    arrival_window_sec: int | None = Field(default=None, ge=30, le=1800)
    zombie_nudge_mins: int | None = Field(default=None, ge=5, le=240)

    @field_validator("theme_preference", mode="before")
    @classmethod
    def normalize_theme(cls, value: object) -> object:
        return _normalize_lower(value)

    @field_validator("door_qr_detail_level", mode="before")
    @classmethod
    def normalize_qr_level(cls, value: object) -> object:
        return _normalize_role_value(value)
