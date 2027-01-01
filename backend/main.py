from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from core.config import Settings, settings
from core.errors import register_exception_handlers
from database import init_db
from routes.admin import router as admin_router
from routes.auth import router as auth_router
from routes.faculty import router as faculty_router
from routes.health import router as health_router
from routes.notifications import router as notifications_router
from routes.public import router as public_router
from routes.queues import router as queues_router
from routes.slots import router as slots_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ensure all ORM tables and partial unique indexes exist before serving traffic."""
    # Why: Keeps fresh Neon PostgreSQL instances self-initializing on server boot while
    # avoiding database calls during pure module imports in unit tests.
    init_db()
    yield


def create_app(app_settings: Settings = settings) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    application = FastAPI(
        title="SyncSpace API",
        version="0.1.0",
        description="Real-Time Faculty Availability & Smart Office-Hour Queue API",
        lifespan=lifespan,
    )

    # Why: Enforce configured CORS origins and disable credentials automatically when
    # FRONTEND_URL=* is used in Phase 1 so browsers never hit invalid wildcard+credentials headers.
    application.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.allowed_cors_origins,
        allow_credentials=app_settings.cors_allow_credentials,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Why: Guarantee every error (4xx/5xx/validation) uses the API_SPEC.md JSON envelope.
    register_exception_handlers(application)
    application.include_router(health_router)
    application.include_router(auth_router)
    application.include_router(faculty_router)
    application.include_router(queues_router)
    application.include_router(slots_router)
    application.include_router(notifications_router)
    application.include_router(public_router)
    application.include_router(admin_router)
    return application


app = create_app()
