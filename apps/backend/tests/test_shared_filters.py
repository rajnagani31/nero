from datetime import datetime, timezone
import pytest

from apps.backend.shared.filters import BaseWorkspaceFilter
from apps.backend.shared.query_helpers import apply_workspace_scope
from apps.backend.agents.pr_reviewer_agent.apps.analytics.core.enums import (
    AnalyticsGranularityEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.analytics.service.bucketing import (
    build_time_buckets,
    compute_period_delta_pct,
    map_values_to_chart_points,
    resolve_effective_granularity,
    resolve_previous_period_range,
)


class MockColumn:
    def __init__(self, name: str):
        self.name = name

    def __eq__(self, other):
        return (self.name, "==", other)

    def in_(self, values):
        return (self.name, "IN", tuple(values))

    def __ge__(self, other):
        return (self.name, ">=", other)

    def __le__(self, other):
        return (self.name, "<=", other)


class MockQuery:
    def __init__(self):
        self.filters = []

    def filter(self, *exprs):
        self.filters.extend(exprs)
        return self


class MockModel:
    repo_id = MockColumn("repo_id")
    team_id = MockColumn("team_id")
    author = MockColumn("author")
    created_at = MockColumn("created_at")


def test_base_workspace_filter_period_resolution():
    filter_week = BaseWorkspaceFilter(period="week")
    start, end = filter_week.resolve_date_range()
    assert start is not None and end is not None
    assert (end - start).days == 7

    filter_month = BaseWorkspaceFilter(period="month")
    start, end = filter_month.resolve_date_range()
    assert (end - start).days == 30

    filter_all = BaseWorkspaceFilter(period="all")
    assert filter_all.resolve_date_range() == (None, None)

    d1 = datetime(2026, 1, 1, tzinfo=timezone.utc)
    d2 = datetime(2026, 1, 15, tzinfo=timezone.utc)
    filter_explicit = BaseWorkspaceFilter(from_date=d1, to_date=d2, period="week")
    assert filter_explicit.resolve_date_range() == (d1, d2)


def test_multi_select_and_all_resolution():
    f = BaseWorkspaceFilter(
        repo_ids="1, 2, all",
        team_ids="all",
        authors="raj, alice",
        period="all",
    )
    assert f.resolved_repo_ids == [1, 2]
    assert f.resolved_team_ids == []
    assert f.resolved_authors == ["raj", "alice"]


def test_invalid_repo_ids_raises():
    f = BaseWorkspaceFilter(repo_ids="1,abc")
    with pytest.raises(ValueError, match="Invalid repository ID"):
        _ = f.resolved_repo_ids


def test_unsupported_period_raises():
    f = BaseWorkspaceFilter(period="invalid_period")
    with pytest.raises(ValueError, match="Unsupported period filter"):
        f.resolve_date_range()


def test_apply_workspace_scope_multi_select():
    q = MockQuery()
    filters = BaseWorkspaceFilter(
        repo_ids="10,20",
        team_ids="team-a",
        authors="raj,bob",
        period="all",
    )
    result = apply_workspace_scope(q, MockModel, filters)
    assert ("repo_id", "IN", (10, 20)) in result.filters
    assert ("team_id", "==", "team-a") in result.filters
    assert ("author", "IN", ("raj", "bob")) in result.filters


def test_granularity_auto_resolution():
    assert (
        resolve_effective_granularity(AnalyticsGranularityEnum.AUTO, "last_7d", None, None)
        == AnalyticsGranularityEnum.DAY
    )
    assert (
        resolve_effective_granularity(AnalyticsGranularityEnum.AUTO, "last_90d", None, None)
        == AnalyticsGranularityEnum.WEEK
    )
    assert (
        resolve_effective_granularity(AnalyticsGranularityEnum.AUTO, "this_year", None, None)
        == AnalyticsGranularityEnum.MONTH
    )
    assert (
        resolve_effective_granularity(AnalyticsGranularityEnum.WEEK, "last_7d", None, None)
        == AnalyticsGranularityEnum.WEEK
    )


def test_data_gaps_represented_as_none_never_zero():
    start = datetime(2026, 11, 1, tzinfo=timezone.utc)
    end = datetime(2026, 11, 3, tzinfo=timezone.utc)
    buckets = build_time_buckets(start, end, AnalyticsGranularityEnum.DAY)
    points = map_values_to_chart_points(buckets, {"2026-11-02": 5.0})
    assert [p.value for p in points] == [None, 5.0, None]


def test_previous_period_and_delta_pct():
    start = datetime(2026, 11, 11, tzinfo=timezone.utc)
    end = datetime(2026, 11, 21, tzinfo=timezone.utc)
    prev_start, prev_end = resolve_previous_period_range(start, end)
    assert prev_end == start
    assert (prev_end - prev_start) == (end - start)
    assert compute_period_delta_pct(15, 10) == "+50%"
    assert compute_period_delta_pct(5, 10) == "-50%"
    assert compute_period_delta_pct(0, 0) == "±0%"
    assert compute_period_delta_pct(5, 0) is None
