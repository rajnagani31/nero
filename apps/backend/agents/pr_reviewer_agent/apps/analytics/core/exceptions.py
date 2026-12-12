from typing import Any


class AnalyticsError(Exception):
    """Base domain exception for analytics operations."""

    status_code: int = 500
    error_code: str = "ANALYTICS_ERROR"

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        error_code: str | None = None,
        detail: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        if error_code is not None:
            self.error_code = error_code
        self.detail = detail or {}


class InvalidAnalyticsFilterError(AnalyticsError):
    """Raised when one or more analytics query parameters are invalid."""

    status_code: int = 400
    error_code: str = "INVALID_ANALYTICS_FILTER"


class AnalyticsQueryError(AnalyticsError):
    """Raised when an analytics database query or aggregation fails."""

    status_code: int = 500
    error_code: str = "ANALYTICS_QUERY_ERROR"
