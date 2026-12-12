from sqlalchemy import desc
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from apps.backend.shared.filters import BaseWorkspaceFilter
from apps.backend.shared.query_helpers import apply_workspace_scope
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.pull_request import (
    PullRequest,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.repository import (
    Repository,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_job import (
    ReviewJob,
    ReviewJobStatusEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_report import (
    ReviewReport,
)
from ..core.exceptions import AnalyticsQueryError


class AnalyticsRepository:
    """
    Database access layer for analytics queries.
    Applies workspace scope consistently across PullRequest, ReviewJob, and ReviewReport.
    """

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_repositories_map(self) -> dict[int, str]:
        try:
            repos = self.db.query(Repository).all()
            return {r.id: (r.full_name or str(r.repo_id or r.id)) for r in repos}
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query repositories") from exc

    def list_pull_requests(
        self,
        filters: BaseWorkspaceFilter,
        *,
        date_field: str = "created_at",
    ) -> list[PullRequest]:
        try:
            query = self.db.query(PullRequest)
            query = apply_workspace_scope(
                query, PullRequest, filters, date_field=date_field
            )
            return query.order_by(desc(PullRequest.created_at)).all()
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query pull requests") from exc

    def count_pull_requests(self, filters: BaseWorkspaceFilter) -> int:
        try:
            query = self.db.query(PullRequest)
            query = apply_workspace_scope(query, PullRequest, filters)
            return int(query.count())
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to count pull requests") from exc

    def count_succeeded_reviews(self, filters: BaseWorkspaceFilter) -> int:
        try:
            query = (
                self.db.query(ReviewJob)
                .join(PullRequest, ReviewJob.pr_id == PullRequest.id)
                .filter(ReviewJob.status == ReviewJobStatusEnum.SUCCEEDED)
            )
            query = apply_workspace_scope(query, PullRequest, filters)
            return int(query.count())
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to count review jobs") from exc

    def list_merged_pull_requests(self, filters: BaseWorkspaceFilter) -> list[PullRequest]:
        try:
            query = self.db.query(PullRequest).filter(
                PullRequest.merged_at.isnot(None),
                PullRequest.created_at.isnot(None),
            )
            query = apply_workspace_scope(
                query, PullRequest, filters, date_field="merged_at"
            )
            return query.all()
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query merged pull requests") from exc

    def list_review_reports(
        self, filters: BaseWorkspaceFilter
    ) -> list[tuple[ReviewReport, PullRequest]]:
        try:
            query = self.db.query(ReviewReport, PullRequest).join(
                PullRequest, ReviewReport.pr_id == PullRequest.id
            )
            query = apply_workspace_scope(query, PullRequest, filters)
            return query.all()
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query review reports") from exc

    def get_latest_report_for_pr(self, pr_id: int) -> ReviewReport | None:
        try:
            return (
                self.db.query(ReviewReport)
                .filter(ReviewReport.pr_id == pr_id)
                .order_by(desc(ReviewReport.created_at))
                .first()
            )
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query latest review report") from exc
