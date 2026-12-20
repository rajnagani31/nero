from fastapi import APIRouter, Depends, HTTPException, Response

from apps.backend.shared.auth import UserPrincipal, get_current_user_from_token
from ..core.exceptions import AnalyticsError
from ..schema import AnalyticsFilterParams
from ..service import AnalyticsService
from .deps import get_analytics_service

router = APIRouter()


@router.get("/analytics/export")
async def export_analytics_csv(
    filters: AnalyticsFilterParams = Depends(),
    service: AnalyticsService = Depends(get_analytics_service),
    current_user: UserPrincipal = Depends(get_current_user_from_token),
):
    """
    Export reviewed PR and caught bugs dataset in CSV format.
    """
    try:
        csv_data = service.generate_csv_export(filters)
    except AnalyticsError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"error_code": exc.error_code, "message": exc.message},
        ) from exc

    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=analytics.csv"},
    )
