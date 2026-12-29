from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from core.config import settings
from core.errors import register_exception_handlers
from routes.health import router as health_router


def create_app() -> FastAPI:
    """Build and configure the FastAPI application instance."""
    application = FastAPI(
        title="SyncSpace API",
        version="0.1.0",
        description="Real-Time Faculty Availability & Smart Office-Hour Queue API",
    )

    # Why: Allow browser requests only from the configured React origin and local Vite dev server.
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Why: Guarantee every error (4xx/5xx/validation) uses the API_SPEC.md JSON envelope.
    register_exception_handlers(application)
    application.include_router(health_router)
    return application


app = create_app()
