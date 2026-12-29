from datetime import datetime, timedelta, timezone
from typing import Any

from jose import JWTError, jwt
from passlib.context import CryptContext

from core.config import settings
from core.errors import SyncSpaceError

JWT_ALGORITHM = "HS256"
DEFAULT_ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24

# Why: bcrypt adds per-password random salts and slow hashing to resist brute-force leaks.
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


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
