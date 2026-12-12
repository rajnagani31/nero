from typing import Optional
from fastapi import APIRouter, Depends, HTTPException

from apps.backend.shared.auth import UserPrincipal, get_current_user_from_token
from ..core.exceptions import AnalyticsError
from ..schema import AnalyticsFilterParams, AnalyticsStatsResponse
from ..service import AnalyticsService
from .deps import get_analytics_service

router = APIRouter()


@router.get("/analytics/stats", response_model=Optional[AnalyticsStatsResponse])
async def get_analytics_stats(
    filters: AnalyticsFilterParams = Depends(),
    service: AnalyticsService = Depends(get_analytics_service),
    current_user: UserPrincipal = Depends(get_current_user_from_token),
):
    """
    Retrieve top-level KPI metrics (Total PRs, Reviews, Avg Merge Time, Bugs Caught).
    Returns null when the selected period has no analytics activity.
    """
    try:
        return service.get_stats(filters)
    except AnalyticsError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc
