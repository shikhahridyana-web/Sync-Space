from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Response payload for GET /health matching docs/API_SPEC.md verbatim."""

    status: str
    database: str
    server_time_utc: str
