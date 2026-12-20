from collections import defaultdict
from dataclasses import dataclass
from statistics import median
from typing import Optional

from apps.backend.shared.filters import BaseWorkspaceFilter
from ..core.enums import AnalyticsGranularityEnum, Kpi1MetricEnum
from ..core.exceptions import InvalidAnalyticsFilterError
from ..repository import AnalyticsRepository
from ..schema import (
    AnalyticsFilterParams,
    PRCommentLeaderboardItem,
    PRsReviewedPanelData,
    RepoMetricItem,
)
from .bucketing import (
    TOP_REPOS_LIMIT,
    TimeBucket,
    bucket_key_for_datetime,
    map_values_to_chart_points,
)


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


def _select_headline_value(
    snapshot: PrReviewMetricsSnapshot,
    metric: Kpi1MetricEnum,
) -> Optional[float]:
    if metric == Kpi1MetricEnum.PRS_REVIEWED:
        return float(snapshot.prs_reviewed)
    if metric == Kpi1MetricEnum.TOTAL_REVIEWS:
        return float(snapshot.total_reviews)
    if metric == Kpi1MetricEnum.AVG_REVIEWS_PER_PR:
        return snapshot.avg_reviews_per_pr
    if metric == Kpi1MetricEnum.MEDIAN_COMMENTS_PER_PR:
        return snapshot.median_comments_per_pr
    if metric == Kpi1MetricEnum.MEAN_COMMENTS_PER_PR:
        return snapshot.mean_comments_per_pr
    raise InvalidAnalyticsFilterError(f"Unsupported KPI 1 metric: '{metric}'")


def build_prs_reviewed_panel(
    repo: AnalyticsRepository,
    filters: AnalyticsFilterParams,
    buckets: list[TimeBucket],
    granularity: AnalyticsGranularityEnum,
    repo_map: dict[int, str],
) -> PRsReviewedPanelData:
    """
    Build KPI 1 (PRs Reviewed by Nero) chart series, top repos by review count,
    and PRs with most comments leaderboard.
    """
    snapshot = compute_pr_review_metrics(repo, filters)
    jobs_with_prs = repo.list_completed_reviews_with_pr(filters)

    reviewed_pr_ids = sorted({pr.id for _, _, pr in jobs_with_prs})
    findings_by_pr = repo.count_findings_by_pr(reviewed_pr_ids)

    prs_by_bucket: dict[str, set[int]] = defaultdict(set)
    reviews_by_bucket: dict[str, int] = defaultdict(int)
    reviews_by_repo: dict[int, int] = defaultdict(int)

    for finished_at, queued_at, pr in jobs_with_prs:
        ts = finished_at or queued_at or pr.created_at
        if ts is not None:
            key = bucket_key_for_datetime(ts, granularity)
            prs_by_bucket[key].add(pr.id)
            reviews_by_bucket[key] += 1
        if pr.repo_id is not None:
            reviews_by_repo[pr.repo_id] += 1

    values_by_key: dict[str, float] = {}
    metric = filters.metric
    for key, pr_ids in prs_by_bucket.items():
        if metric == Kpi1MetricEnum.PRS_REVIEWED:
            values_by_key[key] = float(len(pr_ids))
        elif metric == Kpi1MetricEnum.TOTAL_REVIEWS:
            values_by_key[key] = float(reviews_by_bucket[key])
        elif metric == Kpi1MetricEnum.AVG_REVIEWS_PER_PR:
            values_by_key[key] = round(reviews_by_bucket[key] / len(pr_ids), 2)
        elif metric == Kpi1MetricEnum.MEDIAN_COMMENTS_PER_PR:
            counts = [findings_by_pr.get(pid, 0) for pid in pr_ids]
            values_by_key[key] = round(float(median(counts)), 2)
        elif metric == Kpi1MetricEnum.MEAN_COMMENTS_PER_PR:
            counts = [findings_by_pr.get(pid, 0) for pid in pr_ids]
            values_by_key[key] = round(sum(counts) / len(pr_ids), 2)
        else:
            raise InvalidAnalyticsFilterError(f"Unsupported KPI 1 metric: '{metric}'")

    series = map_values_to_chart_points(buckets, values_by_key)

    top_repos = [
        RepoMetricItem(
            repo_name=repo_map.get(rid, f"repo-{rid}"),
            value=float(count),
            unit=" reviews",
        )
        for rid, count in sorted(
            reviews_by_repo.items(), key=lambda item: (-item[1], item[0])
        )[:TOP_REPOS_LIMIT]
    ]

    top_commented = [
        PRCommentLeaderboardItem(
            pr_number=pr.pr_number or pr.id,
            title=pr.title,
            repo_name=repo_map.get(pr.repo_id, f"repo-{pr.repo_id}") if pr.repo_id else "",
            comment_count=cnt,
            url=pr.url,
        )
        for pr, cnt in repo.list_top_prs_by_comments(filters, limit=5)
    ]

    return PRsReviewedPanelData(
        series=series,
        top_repos=top_repos,
        prs_with_most_comments=top_commented,
        headline_value=_select_headline_value(snapshot, metric),
    )
