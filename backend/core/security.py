from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from core.config import settings
from core.errors import SyncSpaceError
from database import get_db
from models.user import User

JWT_ALGORITHM = "HS256"
DEFAULT_ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24

# Why: bcrypt adds per-password random salts and slow hashing to resist brute-force leaks.
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Why: auto_error=False lets us return our uniform 401 UNAUTHORIZED JSON envelope
# instead of FastAPI's default 403 payload when the Authorization header is omitted.
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using salted bcrypt before storing it in PostgreSQL."""
    return pwd_context.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext login password against the stored bcrypt hash."""
    return pwd_context.verify(plain_password, password_hash)


def create_access_token(
    subject: str | int,
    role: str,
    expires_minutes: int = DEFAULT_ACCESS_TOKEN_EXPIRE_MINUTES,
) -> str:
    """Create a signed HS256 JWT with UTC issue and expiry timestamps (ready for Step B5)."""
    # Why: Signing with the server's JWT_SECRET prevents clients from forging roles or user IDs.
    now_utc = datetime.now(timezone.utc)
    expires_at = now_utc + timedelta(minutes=expires_minutes)
    payload = {
        "sub": str(subject),
        "role": role,
        "iat": int(now_utc.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Validate signature and expiry of a bearer JWT and return its decoded claims."""
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError as exc:
        raise SyncSpaceError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Session expired or invalid token. Please sign in again.",
        ) from exc


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and return the authenticated User from the Authorization Bearer header."""
    # Why: Reject missing, malformed, or orphaned tokens with 401 before any route executes.
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise SyncSpaceError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Authentication required. Please sign in.",
        )

    claims = decode_access_token(credentials.credentials)
    subject = claims.get("sub")
    try:
        user_id = int(subject)
    except (TypeError, ValueError) as exc:
        raise SyncSpaceError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Invalid session token. Please sign in again.",
        ) from exc

    user = db.get(User, user_id)
    if user is None:
        raise SyncSpaceError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Account no longer exists. Please sign in again.",
        )
    return user


def require_student(current_user: User = Depends(get_current_user)) -> User:
    """Allow access only to authenticated STUDENT accounts."""
    # Why: Enforces strict server-side role isolation; client UI guards are never trusted.
    if current_user.role != "STUDENT":
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="Student access is required for this action.",
        )
    return current_user


def require_professor(current_user: User = Depends(get_current_user)) -> User:
    """Allow access only to PROFESSOR accounts approved by a Department Admin."""
    # Why: Enforces strict server-side role isolation so students cannot reach faculty actions.
    if current_user.role != "PROFESSOR":
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="Faculty access is required for this action.",
        )

    # Why: Anti-impersonation guard blocks newly registered or rejected faculty accounts
    # from viewing student queues or altering campus availability until Admin approves them.
    if not current_user.is_approved:
        raise SyncSpaceError(
            status_code=403,
            code="FACULTY_PENDING_APPROVAL",
            message="Your faculty account is awaiting Department Admin approval.",
            details={"approval_status": current_user.approval_status},
        )
    return current_user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Allow access only to authenticated Department ADMIN accounts."""
    # Why: Prevents students or faculty from invoking leave overrides, queue resets, or bans.
    if current_user.role != "ADMIN":
        raise SyncSpaceError(
            status_code=403,
            code="ROLE_FORBIDDEN",
            message="Department Admin access is required for this action.",
        )
    return current_user
