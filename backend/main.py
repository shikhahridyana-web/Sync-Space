from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from core.config import Settings, settings
from core.errors import register_exception_handlers
from routes.health import router as health_router


def create_app(app_settings: Settings = settings) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    application = FastAPI(
        title="SyncSpace API",
        version="0.1.0",
        description="Real-Time Faculty Availability & Smart Office-Hour Queue API",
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
    return application


app = create_app()
