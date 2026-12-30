from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from core.security import get_current_user
from database import get_db
from models.user import User
from schemas.auth import (
    AuthMeResponse,
    AuthTokenResponse,
    DemoLoginRequest,
    LoginRequest,
    RegisterRequest,
    UpdatePreferencesRequest,
    UpdateProfileRequest,
    UserProfileResponse,
)
from schemas.common import error_responses
from services.auth_service import (
    demo_login_user,
    get_current_user_profile,
    login_user,
    register_user,
    update_user_preferences,
    update_user_profile,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(409, 422),
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Register a new student or pending professor account."""
    return register_user(db, payload)


@router.post("/login", response_model=AuthTokenResponse, responses=error_responses(401, 422))
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Authenticate an existing account using email and password."""
    return login_user(db, payload)


@router.post("/demo-login", response_model=AuthTokenResponse, responses=error_responses(404, 422))
def demo_login(payload: DemoLoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """One-tap login for seeded fictional demo accounts (STUDENT, PROFESSOR, ADMIN, etc.)."""
    return demo_login_user(db, payload.role)


@router.get("/me", response_model=AuthMeResponse, responses=error_responses(401))
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthMeResponse:
    """Return the authenticated user's profile, unread count, and server UTC clock."""
    return get_current_user_profile(db, current_user)


@router.patch(
    "/profile",
    response_model=UserProfileResponse,
    responses=error_responses(401, 422),
)
def patch_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    """Complete or edit the signed-in user's campus identity profile."""
    return update_user_profile(db, current_user, payload)


@router.patch(
    "/preferences",
    response_model=UserProfileResponse,
    responses=error_responses(401, 422),
)
def patch_preferences(
    payload: UpdatePreferencesRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    """Update user theme, notification, privacy, or faculty timing preferences."""
    return update_user_preferences(db, current_user, payload)
