from enum import StrEnum


class AnalyticsPeriodEnum(StrEnum):
    ALL = "all"
    WEEK = "week"
    LAST_7D = "last_7d"
    MONTH = "month"
    LAST_30D = "last_30d"
    LAST_MONTH = "last_month"
    LAST_90D = "last_90d"
    THIS_MONTH = "this_month"
    THIS_QUARTER = "this_quarter"
    THIS_YEAR = "this_year"
    SPECIFIC_YEAR = "specific_year"
    CUSTOM = "custom"


class AnalyticsGranularityEnum(StrEnum):
    AUTO = "auto"
    DAY = "day"
    WEEK = "week"
    MONTH = "month"


class AnalyticsTabEnum(StrEnum):
    PR = "pr"
    BUG = "bug"


class Kpi1MetricEnum(StrEnum):
    PRS_REVIEWED = "prs_reviewed"
    TOTAL_REVIEWS = "total_reviews"
    AVG_REVIEWS_PER_PR = "avg_reviews_per_pr"
    MEDIAN_COMMENTS_PER_PR = "median_comments_per_pr"
    MEAN_COMMENTS_PER_PR = "mean_comments_per_pr"


class MergeTimeAggregationEnum(StrEnum):
    MEDIAN = "median"
    MEAN = "mean"
