from fastapi import APIRouter, Depends, HTTPException

from apps.backend.shared.auth import UserPrincipal, get_current_user_from_token
from ..core.exceptions import AnalyticsError
from ..schema import AnalyticsChartsResponse, AnalyticsFilterParams
from ..service import AnalyticsService
from .deps import get_analytics_service

router = APIRouter()


@router.get("/analytics/charts", response_model=AnalyticsChartsResponse)
async def get_analytics_charts(
    filters: AnalyticsFilterParams = Depends(),
    service: AnalyticsService = Depends(get_analytics_service),
    current_user: UserPrincipal = Depends(get_current_user_from_token),
):
    """
    Retrieve timeseries datasets for the 6 interactive dashboard panels.
    """
    try:
        return service.get_charts(filters)
    except AnalyticsError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc
