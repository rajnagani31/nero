from dataclasses import dataclass
from statistics import median
from typing import Optional

from apps.backend.shared.filters import BaseWorkspaceFilter
from ..repository import AnalyticsRepository


@dataclass(frozen=True, slots=True)
class PrReviewMetricsSnapshot:
    """
    Shared KPI 1 & Summary calculation result (BL-01 / BL-02).
    """

    prs_reviewed: int
    total_reviews: int
    avg_reviews_per_pr: Optional[float]
    median_comments_per_pr: Optional[float]
    mean_comments_per_pr: Optional[float]


def compute_pr_review_metrics(
    repo: AnalyticsRepository,
    filters: BaseWorkspaceFilter,
) -> PrReviewMetricsSnapshot:
    """
    Shared calculation engine used by both Main Summary Box (BL-01)
    and KPI 1: PRs Reviewed by Nero (BL-02).
    """
    reviewed_pr_ids = repo.list_reviewed_pr_ids(filters)
    prs_reviewed = len(reviewed_pr_ids)
    total_reviews = repo.count_completed_reviews(filters)

    if prs_reviewed == 0:
        return PrReviewMetricsSnapshot(
            prs_reviewed=0,
            total_reviews=total_reviews,
            avg_reviews_per_pr=None,
            median_comments_per_pr=None,
            mean_comments_per_pr=None,
        )

    avg_reviews_per_pr = round(total_reviews / prs_reviewed, 2)

    findings_by_pr = repo.count_findings_by_pr(reviewed_pr_ids)
    comment_counts = [findings_by_pr.get(pr_id, 0) for pr_id in reviewed_pr_ids]
    median_comments = round(float(median(comment_counts)), 2)
    mean_comments = round(sum(comment_counts) / prs_reviewed, 2)

    return PrReviewMetricsSnapshot(
        prs_reviewed=prs_reviewed,
        total_reviews=total_reviews,
        avg_reviews_per_pr=avg_reviews_per_pr,
        median_comments_per_pr=median_comments,
        mean_comments_per_pr=mean_comments,
    )
