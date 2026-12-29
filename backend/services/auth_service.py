from datetime import datetime, time, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core.errors import SyncSpaceError
from core.security import create_access_token, hash_password, verify_password
from models.system import Notification
from models.user import User
from schemas.auth import (
    AuthMeResponse,
    AuthTokenResponse,
    DemoLoginRole,
    LoginRequest,
    RegisterRequest,
    UserPublicResponse,
)
from services.health_service import format_utc_timestamp

HONORIFIC_TOKENS = {"dr", "dr.", "prof", "prof.", "mr", "mr.", "ms", "ms.", "mrs", "mrs."}

DEMO_EMAIL_BY_ROLE: dict[DemoLoginRole, str] = {
    "STUDENT": "student@syncspace.demo",
    "PROFESSOR": "prof@syncspace.demo",
    "ADMIN": "admin@syncspace.demo",
    "PENDING_PROFESSOR": "pending.prof@syncspace.demo",
    "RESTRICTED_STUDENT": "restricted@syncspace.demo",
}


def _derive_avatar_initials(full_name: str) -> str:
    """Compute short avatar initials while skipping academic titles like Dr. or Prof."""
    parts = [part for part in full_name.split() if part.lower() not in HONORIFIC_TOKENS]
    if not parts:
        parts = full_name.split()
    if len(parts) >= 2:
        return (parts[0][0] + parts[-1][0]).upper()
    if parts:
        return parts[0][:2].upper()
    return "SS"


def _format_optional_utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    normalized = value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
    return format_utc_timestamp(normalized)


def _format_time_value(value: time) -> str:
    return value.strftime("%H:%M:%S")


def serialize_user(user: User) -> UserPublicResponse:
    """Map an ORM User into the public API_SPEC.md payload without password_hash."""
    return UserPublicResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        department=user.department,
        roll_or_faculty_id=user.roll_or_faculty_id,
        academic_year=user.academic_year,
        designation=user.designation,
        cabin_number=user.cabin_number,
        avatar_initials=user.avatar_initials,
        profile_completed=user.profile_completed,
        approval_status=user.approval_status,
        consecutive_misses=user.consecutive_misses,
        cooldown_until=_format_optional_utc(user.cooldown_until),
        banned_until=_format_optional_utc(user.banned_until),
        ban_reason=user.ban_reason,
        queue_mode=user.queue_mode,
        campus_hours_start=_format_time_value(user.campus_hours_start),
        campus_hours_end=_format_time_value(user.campus_hours_end),
        campus_only_visibility=user.campus_only_visibility,
        door_qr_detail_level=user.door_qr_detail_level,
        push_enabled=user.push_enabled,
        backup_alerts_enabled=user.backup_alerts_enabled,
        theme_preference=user.theme_preference,
    )


def _build_token_response(user: User) -> AuthTokenResponse:
    token = create_access_token(subject=user.id, role=user.role)
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=serialize_user(user),
        server_time_utc=format_utc_timestamp(datetime.now(timezone.utc)),
    )


def register_user(db: Session, payload: RegisterRequest) -> AuthTokenResponse:
    """Create a new student or pending professor account and return a signed JWT."""
    # Why: Newly registered professors stay PENDING until Dept. Admin verifies them,
    # preventing impersonation of real faculty members.
    approval_status = "PENDING" if payload.role == "PROFESSOR" else "APPROVED"

    new_user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        department=payload.department,
        roll_or_faculty_id=payload.roll_or_faculty_id,
        academic_year=payload.academic_year,
        designation=payload.designation,
        cabin_number=payload.cabin_number,
        avatar_initials=_derive_avatar_initials(payload.full_name),
        profile_completed=True,
        approval_status=approval_status,
    )
    db.add(new_user)

    # Why: Rely on the UNIQUE(email) DB constraint instead of a check-then-insert query
    # so concurrent sign-ups with the same email atomically return 409 without race bugs.
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise SyncSpaceError(
            status_code=409,
            code="EMAIL_ALREADY_EXISTS",
            message="An account with this email already exists. Please sign in instead.",
        ) from exc

    db.refresh(new_user)
    return _build_token_response(new_user)


def login_user(db: Session, payload: LoginRequest) -> AuthTokenResponse:
    """Authenticate an existing account by email and bcrypt password hash."""
    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()

    # Why: Return the exact same 401 message for unknown emails and wrong passwords so
    # attackers cannot enumerate which campus emails are registered.
    if user is None or not verify_password(payload.password, user.password_hash):
        raise SyncSpaceError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Invalid email or password.",
        )

    return _build_token_response(user)


def demo_login_user(db: Session, role: DemoLoginRole) -> AuthTokenResponse:
    """Issue a token for one of the deterministic fictional accounts seeded for judges."""
    demo_email = DEMO_EMAIL_BY_ROLE[role]
    user = db.execute(select(User).where(User.email == demo_email)).scalar_one_or_none()
    if user is None:
        raise SyncSpaceError(
            status_code=404,
            code="NOT_FOUND",
            message="Demo account is not seeded yet. Please run `python seed.py` first.",
        )
    return _build_token_response(user)


def get_current_user_profile(db: Session, user: User) -> AuthMeResponse:
    """Return the signed-in user profile, live unread notification count, and UTC clock."""
    unread_count = db.execute(
        select(func.count(Notification.id)).where(
            Notification.user_id == user.id,
            Notification.is_read.is_(False),
        )
    ).scalar_one()
    return AuthMeResponse(
        user=serialize_user(user),
        unread_notifications=int(unread_count),
        server_time_utc=format_utc_timestamp(datetime.now(timezone.utc)),
    )
