from typing import List, Optional
from pydantic import BaseModel, Field

from apps.backend.shared.filters import BaseWorkspaceFilter
from ..core.enums import (
    AnalyticsGranularityEnum,
    AnalyticsTabEnum,
    Kpi1MetricEnum,
    MergeTimeAggregationEnum,
)


class AnalyticsFilterParams(BaseWorkspaceFilter):
    """
    Level 2 Analytics query parameters, documented in OpenAPI.
    """

    tab: AnalyticsTabEnum = Field(
        AnalyticsTabEnum.PR,
        description="Sub-tab filter: 'pr' for PR Reviews, 'bug' for Bugs Caught",
    )
    group_by: AnalyticsGranularityEnum = Field(
        AnalyticsGranularityEnum.AUTO,
        description="Time bucketing granularity: 'day', 'week', 'month', or 'auto'",
    )
    metric: Kpi1MetricEnum = Field(
        Kpi1MetricEnum.PRS_REVIEWED,
        description="KPI 1 active metric selector",
    )
    severities: Optional[str] = Field(
        None,
        description="Comma-separated severity filter for KPI 2 (critical,high,medium,low,info)",
    )
    aggregation: MergeTimeAggregationEnum = Field(
        MergeTimeAggregationEnum.MEDIAN,
        description="KPI 3 merge time aggregation: 'median' or 'mean'",
    )

    @property
    def resolved_severities(self) -> list[str]:
        """Return active severity levels; defaults to critical, high, medium, low."""
        if not self.severities:
            return ["critical", "high", "medium", "low"]
        allowed = {"critical", "high", "medium", "low", "info"}
        parsed: list[str] = []
        for raw in self.severities.split(","):
            sev = raw.strip().lower()
            if not sev:
                continue
            if sev not in allowed:
                raise ValueError(f"Unsupported severity filter: '{sev}'")
            if sev not in parsed:
                parsed.append(sev)
        return parsed or ["critical", "high", "medium", "low"]


class AnalyticsStatsResponse(BaseModel):
    total_prs: int = 0
    total_reviews: int = 0
    avg_merge_time_days: float = 0.0
    avg_merge_time_display: str = "0d"
    bugs_caught: int = 0
    bugs_caught_repos_count: int = 0
    prs_delta_pct: Optional[str] = None
    reviews_delta_pct: Optional[str] = None
    merge_time_delta_pct: Optional[str] = None
    addressed_rate_pct: int = 0
    avg_reviews_per_pr: Optional[float] = None
    median_comments_per_pr: Optional[float] = None
    mean_comments_per_pr: Optional[float] = None
    avg_reviews_delta_pct: Optional[str] = None
    median_comments_delta_pct: Optional[str] = None
    mean_comments_delta_pct: Optional[str] = None
    bugs_delta_pct: Optional[str] = None
    addressed_rate_delta_pct: Optional[str] = None
    is_small_sample: bool = False


class ChartPoint(BaseModel):
    date: str
    label: str
    value: Optional[float] = None
    critical: Optional[int] = None
    high: Optional[int] = None
    medium: Optional[int] = None
    low: Optional[int] = None
    info: Optional[int] = None


class RepoMetricItem(BaseModel):
    repo_name: str
    value: float
    unit: str = ""


class PRCommentLeaderboardItem(BaseModel):
    pr_number: int
    title: str
    repo_name: str
    comment_count: int
    url: Optional[str] = None


class ContributorMetricItem(BaseModel):
    name: str
    handle: str
    merged_prs: int


class SeverityBreakdown(BaseModel):
    critical: int = 0
    high: int = 0
    medium: int = 0
    low: int = 0
    info: int = 0


class CommentRatingItem(BaseModel):
    id: int
    title: str
    file_path: str
    upvotes: int
    downvotes: int = 0
    repo_name: Optional[str] = None
    pr_number: Optional[int] = None


class CommentRatingsData(BaseModel):
    upvotes: int = 0
    downvotes: int = 0
    most_upvoted_comments: List[CommentRatingItem] = Field(default_factory=list)


class PRsReviewedPanelData(BaseModel):
    series: List[ChartPoint] = Field(default_factory=list)
    breakdown: List[RepoMetricItem] = Field(default_factory=list)
    top_repos: List[RepoMetricItem] = Field(default_factory=list)
    prs_with_most_comments: List[PRCommentLeaderboardItem] = Field(default_factory=list)
    headline_value: Optional[float] = None


class BugsCaughtPanelData(BaseModel):
    series: List[ChartPoint] = Field(default_factory=list)
    breakdown: List[RepoMetricItem] = Field(default_factory=list)
    top_repos: List[RepoMetricItem] = Field(default_factory=list)
    severity_breakdown: SeverityBreakdown = Field(default_factory=SeverityBreakdown)
    severity: SeverityBreakdown = Field(default_factory=SeverityBreakdown)


class AvgMergeTimePanelData(BaseModel):
    series: List[ChartPoint] = Field(default_factory=list)
    breakdown: List[RepoMetricItem] = Field(default_factory=list)
    top_repos: List[RepoMetricItem] = Field(default_factory=list)
    period_average: Optional[float] = None
    delta_pct: Optional[str] = None


class TopContributorsPanelData(BaseModel):
    series: List[ChartPoint] = Field(default_factory=list)
    breakdown: List[ContributorMetricItem] = Field(default_factory=list)
    contributors: List[ContributorMetricItem] = Field(default_factory=list)


class AddressedRatePanelData(BaseModel):
    series: List[ChartPoint] = Field(default_factory=list)
    breakdown: List[RepoMetricItem] = Field(default_factory=list)
    top_repos: List[RepoMetricItem] = Field(default_factory=list)
    headline_pct: Optional[float] = None
    addressed_count: Optional[int] = None
    total_count: Optional[int] = None
    delta_pts: Optional[str] = None
    period_average: Optional[float] = None


class AnalyticsChartsResponse(BaseModel):
    period: str
    group_by: str
    prs_reviewed: PRsReviewedPanelData
    bugs_caught: BugsCaughtPanelData
    avg_merge_time: AvgMergeTimePanelData
    top_contributors: TopContributorsPanelData
    addressed_rate: AddressedRatePanelData
    comment_ratings: CommentRatingsData
