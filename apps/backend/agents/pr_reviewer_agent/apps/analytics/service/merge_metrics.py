from collections import defaultdict
from datetime import datetime, timezone
from statistics import median
from typing import Optional

from ..core.enums import AnalyticsGranularityEnum, MergeTimeAggregationEnum
from ..core.exceptions import InvalidAnalyticsFilterError
from ..repository import AnalyticsRepository
from ..schema import (
    AnalyticsFilterParams,
    AvgMergeTimePanelData,
    RepoMetricItem,
)
from .bucketing import (
    TimeBucket,
    bucket_key_for_datetime,
    compute_period_delta_pct,
    map_values_to_chart_points,
)

_SECONDS_PER_DAY = 86400.0


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_merge_lead_time_days(created_at: datetime, merged_at: datetime) -> float:
    """Compute non-negative merge lead time in days between PR creation and merge."""
    diff_seconds = (_ensure_utc(merged_at) - _ensure_utc(created_at)).total_seconds()
    return max(0.0, diff_seconds) / _SECONDS_PER_DAY


def _aggregate_durations(
    durations: list[float],
    aggregation: MergeTimeAggregationEnum,
) -> float:
    if aggregation == MergeTimeAggregationEnum.MEDIAN:
        return round(float(median(durations)), 2)
    if aggregation == MergeTimeAggregationEnum.MEAN:
        return round(sum(durations) / len(durations), 2)
    raise InvalidAnalyticsFilterError(
        f"Unsupported merge time aggregation: '{aggregation}'"
    )


def build_avg_merge_time_panel(
    repo: AnalyticsRepository,
    filters: AnalyticsFilterParams,
    prev_filter: Optional[AnalyticsFilterParams],
    buckets: list[TimeBucket],
    granularity: AnalyticsGranularityEnum,
    repo_map: dict[int, str],
) -> AvgMergeTimePanelData:
    """
    Build KPI 3 (Average time to merge) timeseries, period benchmark,
    period-over-period delta, and slowest repositories breakdown.
    """
    aggregation = filters.aggregation
    if aggregation not in (
        MergeTimeAggregationEnum.MEDIAN,
        MergeTimeAggregationEnum.MEAN,
    ):
        raise InvalidAnalyticsFilterError(
            f"Unsupported merge time aggregation: '{aggregation}'"
        )

    merged_prs = repo.list_merged_pull_requests(filters)
    if not merged_prs:
        empty_series = map_values_to_chart_points(buckets, {})
        return AvgMergeTimePanelData(
            series=empty_series,
            breakdown=[],
            top_repos=[],
            period_average=None,
            delta_pct=None,
        )

    all_durations: list[float] = []
    bucket_durations: dict[str, list[float]] = defaultdict(list)
    repo_durations: dict[int, list[float]] = defaultdict(list)

    for pr in merged_prs:
        if pr.created_at is None or pr.merged_at is None:
            continue
        lead_days = compute_merge_lead_time_days(pr.created_at, pr.merged_at)
        all_durations.append(lead_days)

        bucket_key = bucket_key_for_datetime(pr.merged_at, granularity)
        bucket_durations[bucket_key].append(lead_days)

        if pr.repo_id is not None:
            repo_durations[pr.repo_id].append(lead_days)

    if not all_durations:
        empty_series = map_values_to_chart_points(buckets, {})
        return AvgMergeTimePanelData(
            series=empty_series,
            breakdown=[],
            top_repos=[],
            period_average=None,
            delta_pct=None,
        )

    period_average = _aggregate_durations(all_durations, aggregation)

    delta_pct: Optional[str] = None
    if prev_filter is not None:
        prev_merged_prs = repo.list_merged_pull_requests(prev_filter)
        prev_durations = [
            compute_merge_lead_time_days(pr.created_at, pr.merged_at)
            for pr in prev_merged_prs
            if pr.created_at is not None and pr.merged_at is not None
        ]
        if prev_durations:
            prev_average = _aggregate_durations(prev_durations, aggregation)
            delta_pct = compute_period_delta_pct(period_average, prev_average)

    bucket_values = {
        key: _aggregate_durations(values, aggregation)
        for key, values in bucket_durations.items()
    }
    series = map_values_to_chart_points(buckets, bucket_values)

    top_repos = sorted(
        [
            RepoMetricItem(
                repo_name=repo_map.get(repo_id, f"repo-{repo_id}"),
                value=_aggregate_durations(values, aggregation),
                unit="d",
            )
            for repo_id, values in repo_durations.items()
        ],
        key=lambda item: (-item.value, item.repo_name),
    )[:5]

    return AvgMergeTimePanelData(
        series=series,
        breakdown=top_repos,
        top_repos=top_repos,
        period_average=period_average,
        delta_pct=delta_pct,
    )
