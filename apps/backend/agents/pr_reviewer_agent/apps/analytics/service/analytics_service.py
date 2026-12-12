import csv
import io
from sqlalchemy.orm import Session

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

    def get_stats(self, filters: AnalyticsFilterParams) -> AnalyticsStatsResponse:
        self._validate_filters(filters)

        total_prs = self.repo.count_pull_requests(filters)
        total_reviews = self.repo.count_succeeded_reviews(filters)
        merged_prs = self.repo.list_merged_pull_requests(filters)

        total_merge_seconds = 0.0
        for mpr in merged_prs:
            if mpr.merged_at and mpr.created_at:
                diff = mpr.merged_at - mpr.created_at
                total_merge_seconds += max(0.0, diff.total_seconds())

        avg_merge_days = (
            round((total_merge_seconds / len(merged_prs)) / 86400.0, 1)
            if merged_prs
            else 0.0
        )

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

        prev_filter = self._build_previous_filter(filters)
        prs_delta_pct = None
        reviews_delta_pct = None
        if prev_filter is not None:
            prev_prs = self.repo.count_pull_requests(prev_filter)
            prev_reviews = self.repo.count_succeeded_reviews(prev_filter)
            prs_delta_pct = compute_period_delta_pct(total_prs, prev_prs)
            reviews_delta_pct = compute_period_delta_pct(total_reviews, prev_reviews)

        return AnalyticsStatsResponse(
            total_prs=total_prs,
            total_reviews=total_reviews,
            avg_merge_time_days=avg_merge_days,
            avg_merge_time_display=f"{avg_merge_days}d",
            bugs_caught=total_bugs,
            bugs_caught_repos_count=len(repos_with_bugs),
            prs_delta_pct=prs_delta_pct,
            reviews_delta_pct=reviews_delta_pct,
            merge_time_delta_pct=None,
            addressed_rate_pct=0,
            is_small_sample=0 < total_prs < 5,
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

        return AnalyticsChartsResponse(
            period=filters.period or "month",
            group_by=effective_granularity.value,
            prs_reviewed=PRsReviewedPanelData(series=list(empty_series)),
            bugs_caught=BugsCaughtPanelData(series=list(empty_series)),
            avg_merge_time=AvgMergeTimePanelData(series=list(empty_series)),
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
