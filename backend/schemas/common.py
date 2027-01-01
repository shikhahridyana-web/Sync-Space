from typing import Any

from pydantic import BaseModel, Field


class ErrorResponse(BaseModel):
    """Uniform non-2xx error envelope matching docs/API_SPEC.md verbatim."""

    code: str = Field(examples=["SLOT_TAKEN"])
    message: str = Field(examples=["This slot was just booked by another student. Refreshing open slots."])
    details: dict[str, Any] = Field(default_factory=dict)


_ERROR_DESCRIPTIONS: dict[int, str] = {
    400: "Bad request",
    401: "Unauthorized — missing, invalid, or expired JWT",
    403: "Forbidden — role restriction, pending faculty approval, or account ban",
    404: "Resource not found",
    409: "Conflict — slot taken/overlap, queue cap/closed, faculty unavailable, or invalid transition",
    410: "Gone — turn expired on server clock or professor went busy mid-countdown",
    422: "Validation error",
    429: "Too many requests — missed-turn cooldown active or spam rate limit exceeded",
    503: "Service unavailable — database unreachable",
}


def error_responses(*status_codes: int) -> dict[int | str, dict[str, Any]]:
    """Build concise OpenAPI `responses` metadata using the shared ErrorResponse schema."""
    return {
        code: {
            "model": ErrorResponse,
            "description": _ERROR_DESCRIPTIONS.get(code, "Request error"),
        }
        for code in status_codes
    }
