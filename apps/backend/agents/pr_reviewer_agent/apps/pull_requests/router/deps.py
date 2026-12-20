from fastapi import Depends
from sqlalchemy.orm import Session

from ...workspace import get_workspace_db
from ..service import PullRequestService


def get_pr_service(db: Session = Depends(get_workspace_db)) -> PullRequestService:
    return PullRequestService(db)
