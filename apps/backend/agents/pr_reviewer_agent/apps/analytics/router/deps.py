from fastapi import Depends
from sqlalchemy.orm import Session

from ...workspace import get_workspace_db
from ..service import AnalyticsService


def get_analytics_service(db: Session = Depends(get_workspace_db)) -> AnalyticsService:
    return AnalyticsService(db)
