"""Limit dashboard reads and action targets to the current user's active links."""
from collections.abc import Iterator

from fastapi import Depends, HTTPException
from sqlalchemy import event, select
from sqlalchemy.orm import ORMExecuteState, Session, with_loader_criteria

from apps.backend.bot.application.core.database import get_db
from apps.backend.bot.application.dependencies.auth import get_current_user_from_db
from apps.backend.bot.application.service.auth_service import AuthenticatedPrincipal
from .code_reviewer.model.pull_request import PullRequest
from .code_reviewer.model.repository import Repository
from .code_reviewer.model.review_report import ReviewReport
from .code_reviewer.model.review_finding import ReviewFinding
from .code_reviewer.model.review_job import ReviewJob


def get_workspace_db(
    user: AuthenticatedPrincipal = Depends(get_current_user_from_db),
    db: Session = Depends(get_db),
) -> Iterator[Session]:
    if user.user_type == "guest":
        raise HTTPException(403, "Sign in to access repository data.")

    # PRs can arrive before a user finishes linking. The active repository
    # association, not the owner recorded when the PR arrived, controls access.
    repositories = Repository.__table__.c
    pulls = PullRequest.__table__.c
    reports = ReviewReport.__table__.c
    active = (
        (repositories.user_id == user.id)
        & repositories.is_active.is_(True)
        & repositories.is_deleted.is_not(True)
    )
    repo_ids = select(repositories.id).where(active).correlate(None)
    pr_ids = select(pulls.id).where(pulls.repo_id.in_(repo_ids)).correlate(None)
    report_ids = select(reports.id).where(reports.pr_id.in_(pr_ids)).correlate(None)
    rules = (
        with_loader_criteria(Repository, active, include_aliases=True),
        with_loader_criteria(PullRequest, PullRequest.repo_id.in_(repo_ids), include_aliases=True),
        with_loader_criteria(ReviewReport, ReviewReport.pr_id.in_(pr_ids), include_aliases=True),
        with_loader_criteria(ReviewJob, ReviewJob.pr_id.in_(pr_ids), include_aliases=True),
        with_loader_criteria(ReviewFinding, ReviewFinding.report_id.in_(report_ids), include_aliases=True),
    )

    def apply_scope(query: ORMExecuteState) -> None:
        if query.is_select:
            query.statement = query.statement.options(*rules)

    event.listen(db, "do_orm_execute", apply_scope)
    try:
        yield db
    finally:
        event.remove(db, "do_orm_execute", apply_scope)
