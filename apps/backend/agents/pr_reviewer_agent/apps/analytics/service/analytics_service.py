import csv
import io
from typing import Optional
from sqlalchemy.orm import Session

from apps.backend.shared.filters import BaseWorkspaceFilter
from ..core.exceptions import InvalidAnalyticsFilterError
from ..repository import AnalyticsRepository
from ..schema import (
    AddressedRatePanelData,
    AnalyticsChartsResponse,
    AnalyticsFilterParams,
    AnalyticsStatsResponse,
    AvgMergeTimePanelData,
    BugsCaughtPanelData,
    CommentRatingsData,
    PRsReviewedPanelData,
    TopContributorsPanelData,
)
from .bucketing import (
    build_time_buckets,
    compute_period_delta_pct,
    map_values_to_chart_points,
    resolve_effective_granularity,
    resolve_previous_period_range,
)
from .bugs_metrics import build_bugs_caught_panel
from .merge_metrics import build_avg_merge_time_panel
from .review_metrics import build_prs_reviewed_panel, compute_pr_review_metrics


class AnalyticsService:
    """
    Orchestrates analytics filter validation, repository queries, bucketing,
    and period-over-period calculations.
    """

    def __init__(self, db: Session) -> None:
        self.repo = AnalyticsRepository(db)

    def _validate_filters(self, filters: AnalyticsFilterParams) -> None:
        try:
            _ = filters.resolved_repo_ids
            _ = filters.resolved_team_ids
            _ = filters.resolved_authors
            _ = filters.resolved_severities
            _ = filters.resolve_date_range()
        except ValueError as exc:
            raise InvalidAnalyticsFilterError(str(exc)) from exc

    def _build_previous_filter(
        self, filters: AnalyticsFilterParams
    ) -> AnalyticsFilterParams | None:
        start_dt, end_dt = filters.resolve_date_range()
        prev_start, prev_end = resolve_previous_period_range(start_dt, end_dt)
        if prev_start is None or prev_end is None:
            return None
        return filters.model_copy(
            update={"from_date": prev_start, "to_date": prev_end, "period": "custom"}
        )

    def _compute_avg_merge_days(self, filters: BaseWorkspaceFilter) -> tuple[float, int]:
        merged_prs = self.repo.list_merged_pull_requests(filters)
        if not merged_prs:
            return 0.0, 0
        total_merge_seconds = 0.0
        for mpr in merged_prs:
            if mpr.merged_at and mpr.created_at:
                diff = mpr.merged_at - mpr.created_at
                total_merge_seconds += max(0.0, diff.total_seconds())
        return round((total_merge_seconds / len(merged_prs)) / 86400.0, 1), len(merged_prs)

    def _compute_bugs_summary(self, filters: BaseWorkspaceFilter) -> tuple[int, int]:
        reports = self.repo.list_review_reports(filters)
        total_bugs = 0
        repos_with_bugs: set[int] = set()
        for report, pr in reports:
            totals = report.totals_json or {}
            bugs = totals.get("bug", 0) + totals.get("critical", 0) + totals.get("high", 0)
            if bugs > 0:
                total_bugs += bugs
                if pr.repo_id:
                    repos_with_bugs.add(pr.repo_id)
        return total_bugs, len(repos_with_bugs)

    def get_stats(
        self, filters: AnalyticsFilterParams
    ) -> Optional[AnalyticsStatsResponse]:
        self._validate_filters(filters)

        current_reviews = compute_pr_review_metrics(self.repo, filters)
        avg_merge_days, merged_count = self._compute_avg_merge_days(filters)
        total_bugs, bugs_repos_count = self._compute_bugs_summary(filters)

        if (
            current_reviews.prs_reviewed == 0
            and current_reviews.total_reviews == 0
            and total_bugs == 0
            and merged_count == 0
        ):
            return None

        prs_delta_pct = None
        reviews_delta_pct = None
        avg_reviews_delta_pct = None
        median_comments_delta_pct = None
        mean_comments_delta_pct = None
        merge_time_delta_pct = None
        bugs_delta_pct = None

        prev_filter = self._build_previous_filter(filters)
        if prev_filter is not None:
            prev_reviews = compute_pr_review_metrics(self.repo, prev_filter)
            prev_merge_days, prev_merged_count = self._compute_avg_merge_days(prev_filter)
            prev_bugs, _ = self._compute_bugs_summary(prev_filter)

            prs_delta_pct = compute_period_delta_pct(
                current_reviews.prs_reviewed, prev_reviews.prs_reviewed
            )
            reviews_delta_pct = compute_period_delta_pct(
                current_reviews.total_reviews, prev_reviews.total_reviews
            )
            if (
                current_reviews.avg_reviews_per_pr is not None
                and prev_reviews.avg_reviews_per_pr is not None
            ):
                avg_reviews_delta_pct = compute_period_delta_pct(
                    current_reviews.avg_reviews_per_pr, prev_reviews.avg_reviews_per_pr
                )
            if (
                current_reviews.median_comments_per_pr is not None
                and prev_reviews.median_comments_per_pr is not None
            ):
                median_comments_delta_pct = compute_period_delta_pct(
                    current_reviews.median_comments_per_pr,
                    prev_reviews.median_comments_per_pr,
                )
            if (
                current_reviews.mean_comments_per_pr is not None
                and prev_reviews.mean_comments_per_pr is not None
            ):
                mean_comments_delta_pct = compute_period_delta_pct(
                    current_reviews.mean_comments_per_pr,
                    prev_reviews.mean_comments_per_pr,
                )
            if merged_count > 0 and prev_merged_count > 0:
                merge_time_delta_pct = compute_period_delta_pct(
                    avg_merge_days, prev_merge_days
                )
            bugs_delta_pct = compute_period_delta_pct(total_bugs, prev_bugs)

        return AnalyticsStatsResponse(
            total_prs=current_reviews.prs_reviewed,
            total_reviews=current_reviews.total_reviews,
            avg_merge_time_days=avg_merge_days,
            avg_merge_time_display=f"{avg_merge_days}d",
            bugs_caught=total_bugs,
            bugs_caught_repos_count=bugs_repos_count,
            prs_delta_pct=prs_delta_pct,
            reviews_delta_pct=reviews_delta_pct,
            merge_time_delta_pct=merge_time_delta_pct,
            addressed_rate_pct=0,
            avg_reviews_per_pr=current_reviews.avg_reviews_per_pr,
            median_comments_per_pr=current_reviews.median_comments_per_pr,
            mean_comments_per_pr=current_reviews.mean_comments_per_pr,
            avg_reviews_delta_pct=avg_reviews_delta_pct,
            median_comments_delta_pct=median_comments_delta_pct,
            mean_comments_delta_pct=mean_comments_delta_pct,
            bugs_delta_pct=bugs_delta_pct,
            addressed_rate_delta_pct=None,
            is_small_sample=0 < current_reviews.prs_reviewed < 10,
        )

    def get_charts(self, filters: AnalyticsFilterParams) -> AnalyticsChartsResponse:
        self._validate_filters(filters)

        start_dt, end_dt = filters.resolve_date_range()
        effective_granularity = resolve_effective_granularity(
            filters.group_by,
            filters.period,
            start_dt,
            end_dt,
        )
        buckets = build_time_buckets(start_dt, end_dt, effective_granularity)
        empty_series = map_values_to_chart_points(buckets, {})
        repo_map = self.repo.get_repositories_map()

        prs_reviewed_panel = build_prs_reviewed_panel(
            self.repo,
            filters,
            buckets,
            effective_granularity,
            repo_map,
        )
        bugs_caught_panel = build_bugs_caught_panel(
            self.repo,
            filters,
            buckets,
            effective_granularity,
            repo_map,
        )
        prev_filter = self._build_previous_filter(filters)
        avg_merge_time_panel = build_avg_merge_time_panel(
            self.repo,
            filters,
            prev_filter,
            buckets,
            effective_granularity,
            repo_map,
        )

        return AnalyticsChartsResponse(
            period=filters.period or "month",
            group_by=effective_granularity.value,
            prs_reviewed=prs_reviewed_panel,
            bugs_caught=bugs_caught_panel,
            avg_merge_time=avg_merge_time_panel,
            top_contributors=TopContributorsPanelData(series=list(empty_series)),
            addressed_rate=AddressedRatePanelData(series=list(empty_series)),
            comment_ratings=CommentRatingsData(),
        )

    def generate_csv_export(self, filters: AnalyticsFilterParams) -> str:
        self._validate_filters(filters)

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow([
            "Pull Request ID",
            "PR Number",
            "Repository",
            "Title",
            "Author",
            "State",
            "Created At",
            "Merged At",
            "Risk Score",
            "Bugs Caught",
        ])

        repo_map = self.repo.get_repositories_map()
        prs = self.repo.list_pull_requests(filters)

        for pr in prs:
            repo_name = repo_map.get(pr.repo_id, f"repo-{pr.repo_id}") if pr.repo_id else ""
            report = self.repo.get_latest_report_for_pr(pr.id)
            risk_score = float(report.risk_score) if report and report.risk_score else 0.0
            bugs = (report.totals_json or {}).get("bug", 0) if report else 0

            writer.writerow([
                pr.id,
                pr.pr_number,
                repo_name,
                pr.title,
                pr.author,
                pr.state.value if pr.state else "open",
                pr.created_at.isoformat() if pr.created_at else "",
                pr.merged_at.isoformat() if pr.merged_at else "",
                risk_score,
                bugs,
            ])

        return output.getvalue()
