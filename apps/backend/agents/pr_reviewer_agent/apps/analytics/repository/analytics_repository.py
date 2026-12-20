from datetime import datetime
from typing import Optional

from sqlalchemy import String, cast, desc, func
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from apps.backend.shared.filters import BaseWorkspaceFilter
from apps.backend.shared.query_helpers import apply_workspace_scope
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.pull_request import (
    PRStateEnum,
    PullRequest,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.repository import (
    Repository,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_finding import (
    FindingSeverityEnum,
    ReviewFinding,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_job import (
    ReviewJob,
    ReviewJobStatusEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_report import (
    ReviewReport,
)
from ..core.exceptions import AnalyticsQueryError

_COMPLETED_REVIEW_STATUS_VALUES = (
    ReviewJobStatusEnum.SUCCEEDED.name,
    ReviewJobStatusEnum.SUCCEEDED.value,
    ReviewJobStatusEnum.PARTIALLY_SUCCEEDED.name,
    ReviewJobStatusEnum.PARTIALLY_SUCCEEDED.value,
)


class AnalyticsRepository:
    """
    Database access layer for analytics queries.
    Applies workspace scope consistently across PullRequest, ReviewJob, ReviewReport, and ReviewFinding.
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

    def list_reviewed_pr_ids(self, filters: BaseWorkspaceFilter) -> list[int]:
        """Return deduplicated PR IDs with at least one completed review (excluding failed/canceled)."""
        try:
            query = (
                self.db.query(ReviewJob.pr_id)
                .join(PullRequest, ReviewJob.pr_id == PullRequest.id)
                .filter(cast(ReviewJob.status, String).in_(_COMPLETED_REVIEW_STATUS_VALUES))
                .distinct()
            )
            query = apply_workspace_scope(query, PullRequest, filters)
            return [int(row[0]) for row in query.all()]
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query reviewed pull requests") from exc

    def count_completed_reviews(self, filters: BaseWorkspaceFilter) -> int:
        """Count total completed review runs across pushes/commits (excluding failed/canceled)."""
        try:
            query = (
                self.db.query(ReviewJob)
                .join(PullRequest, ReviewJob.pr_id == PullRequest.id)
                .filter(cast(ReviewJob.status, String).in_(_COMPLETED_REVIEW_STATUS_VALUES))
            )
            query = apply_workspace_scope(query, PullRequest, filters)
            return int(query.count())
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to count review jobs") from exc

    def list_completed_reviews_with_pr(
        self, filters: BaseWorkspaceFilter
    ) -> list[tuple[Optional[datetime], Optional[datetime], PullRequest]]:
        """Return (finished_at, queued_at, PullRequest) for completed reviews in scope."""
        try:
            query = (
                self.db.query(
                    ReviewJob.finished_at,
                    ReviewJob.queued_at,
                    PullRequest,
                )
                .join(PullRequest, ReviewJob.pr_id == PullRequest.id)
                .filter(cast(ReviewJob.status, String).in_(_COMPLETED_REVIEW_STATUS_VALUES))
            )
            query = apply_workspace_scope(query, PullRequest, filters)
            return query.all()
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query completed review runs") from exc

    def count_findings_by_pr(self, pr_ids: list[int]) -> dict[int, int]:
        """Count total ReviewFinding comments grouped by PR ID."""
        if not pr_ids:
            return {}
        try:
            rows = (
                self.db.query(ReviewReport.pr_id, func.count(ReviewFinding.id))
                .join(ReviewFinding, ReviewFinding.report_id == ReviewReport.id)
                .filter(ReviewReport.pr_id.in_(pr_ids))
                .group_by(ReviewReport.pr_id)
                .all()
            )
            return {int(pr_id): int(count) for pr_id, count in rows}
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to count review findings per PR") from exc

    def list_top_prs_by_comments(
        self, filters: BaseWorkspaceFilter, *, limit: int = 5
    ) -> list[tuple[PullRequest, int]]:
        """Return reviewed PRs ordered by comment count descending."""
        try:
            reviewed_pr_ids = self.list_reviewed_pr_ids(filters)
            if not reviewed_pr_ids:
                return []
            rows = (
                self.db.query(PullRequest, func.count(ReviewFinding.id).label("cnt"))
                .join(ReviewReport, ReviewReport.pr_id == PullRequest.id)
                .join(ReviewFinding, ReviewFinding.report_id == ReviewReport.id)
                .filter(PullRequest.id.in_(reviewed_pr_ids))
                .group_by(PullRequest.id)
                .order_by(desc("cnt"), desc(PullRequest.created_at))
                .limit(limit)
                .all()
            )
            return [(pr, int(cnt)) for pr, cnt in rows]
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query PR comment leaderboard") from exc

    def list_findings_with_pr(
        self,
        filters: BaseWorkspaceFilter,
        severities: list[str],
    ) -> list[tuple[ReviewFinding, ReviewReport, PullRequest]]:
        """Return ReviewFinding rows filtered by severity and workspace scope."""
        if not severities:
            return []
        try:
            severity_enums = [FindingSeverityEnum(s) for s in severities]
            query = (
                self.db.query(ReviewFinding, ReviewReport, PullRequest)
                .join(ReviewReport, ReviewFinding.report_id == ReviewReport.id)
                .join(PullRequest, ReviewReport.pr_id == PullRequest.id)
                .filter(ReviewFinding.severity.in_(severity_enums))
            )
            query = apply_workspace_scope(query, PullRequest, filters)
            return query.order_by(ReviewFinding.created_at.asc()).all()
        except SQLAlchemyError as exc:
            raise AnalyticsQueryError("Failed to query review findings") from exc

    def list_merged_pull_requests(self, filters: BaseWorkspaceFilter) -> list[PullRequest]:
        try:
            query = self.db.query(PullRequest).filter(
                PullRequest.state == PRStateEnum.MERGED,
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
