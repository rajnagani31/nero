from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from ..core.enums import AnalyticsGranularityEnum, AnalyticsPeriodEnum
from ..core.exceptions import InvalidAnalyticsFilterError
from ..schema.analytics_schema import ChartPoint

TOP_REPOS_LIMIT = 3


@dataclass(frozen=True, slots=True)
class TimeBucket:
    key: str
    label: str
    start_dt: datetime
    end_dt: datetime


def resolve_effective_granularity(
    requested: AnalyticsGranularityEnum,
    period: Optional[str],
    start_dt: Optional[datetime],
    end_dt: Optional[datetime],
) -> AnalyticsGranularityEnum:
    """
    Resolve 'auto' granularity to day, week, or month using the canonical
    bucketing table matching the frontend filter specification.
    """
    if requested in (
        AnalyticsGranularityEnum.DAY,
        AnalyticsGranularityEnum.WEEK,
        AnalyticsGranularityEnum.MONTH,
    ):
        return requested
    if requested != AnalyticsGranularityEnum.AUTO:
        raise InvalidAnalyticsFilterError(f"Unsupported granularity: '{requested}'")

    normalized_period = (period or AnalyticsPeriodEnum.MONTH.value).lower()
    if normalized_period in (
        AnalyticsPeriodEnum.ALL.value,
        AnalyticsPeriodEnum.THIS_YEAR.value,
        AnalyticsPeriodEnum.SPECIFIC_YEAR.value,
    ):
        return AnalyticsGranularityEnum.MONTH

    if normalized_period in (
        AnalyticsPeriodEnum.WEEK.value,
        AnalyticsPeriodEnum.LAST_7D.value,
        AnalyticsPeriodEnum.MONTH.value,
        AnalyticsPeriodEnum.LAST_30D.value,
        AnalyticsPeriodEnum.LAST_MONTH.value,
        AnalyticsPeriodEnum.THIS_MONTH.value,
    ):
        return AnalyticsGranularityEnum.DAY

    if normalized_period in (
        AnalyticsPeriodEnum.LAST_90D.value,
        AnalyticsPeriodEnum.THIS_QUARTER.value,
    ):
        return AnalyticsGranularityEnum.WEEK

    if start_dt and end_dt:
        inclusive_days = max(1, (end_dt.date() - start_dt.date()).days + 1)
        if inclusive_days <= 30:
            return AnalyticsGranularityEnum.DAY
        if inclusive_days <= 180:
            return AnalyticsGranularityEnum.WEEK
        return AnalyticsGranularityEnum.MONTH

    return AnalyticsGranularityEnum.DAY


def resolve_previous_period_range(
    start_dt: Optional[datetime],
    end_dt: Optional[datetime],
) -> tuple[Optional[datetime], Optional[datetime]]:
    """
    Compute the immediately preceding period of the exact same duration.
    Returns (None, None) when the current range is unbounded ('all').
    """
    if start_dt is None or end_dt is None:
        return None, None
    duration = end_dt - start_dt
    if duration.total_seconds() <= 0:
        return None, None
    prev_end = start_dt
    prev_start = prev_end - duration
    return prev_start, prev_end


def compute_period_delta_pct(
    current: float,
    previous: Optional[float],
) -> Optional[str]:
    """
    Compute formatted period-over-period percentage delta (e.g. '+25%', '-56%', '±0%').
    Returns None when there is no prior period or prior baseline is zero while current > 0.
    """
    if previous is None:
        return None
    if previous == 0:
        if current == 0:
            return "±0%"
        return None
    pct = round(((current - previous) / previous) * 100)
    if pct > 0:
        return f"+{pct}%"
    if pct < 0:
        return f"{pct}%"
    return "±0%"


def _start_of_day(dt: datetime) -> datetime:
    return datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)


def _start_of_week(dt: datetime) -> datetime:
    day_start = _start_of_day(dt)
    return day_start - timedelta(days=day_start.weekday())


def _start_of_month(dt: datetime) -> datetime:
    return datetime(dt.year, dt.month, 1, tzinfo=timezone.utc)


def _next_month(dt: datetime) -> datetime:
    if dt.month == 12:
        return datetime(dt.year + 1, 1, 1, tzinfo=timezone.utc)
    return datetime(dt.year, dt.month + 1, 1, tzinfo=timezone.utc)


def build_time_buckets(
    start_dt: Optional[datetime],
    end_dt: Optional[datetime],
    granularity: AnalyticsGranularityEnum,
    *,
    now: Optional[datetime] = None,
) -> list[TimeBucket]:
    """
    Generate ordered, contiguous TimeBucket slices across [start_dt, end_dt].
    """
    current_now = now or datetime.now(timezone.utc)
    effective_end = end_dt or current_now
    effective_start = start_dt or (effective_end - timedelta(days=30))

    if granularity == AnalyticsGranularityEnum.DAY:
        cursor = _start_of_day(effective_start)
        end_limit = _start_of_day(effective_end)
        buckets: list[TimeBucket] = []
        while cursor <= end_limit:
            nxt = cursor + timedelta(days=1)
            buckets.append(
                TimeBucket(
                    key=cursor.strftime("%Y-%m-%d"),
                    label=f"{cursor.day} {cursor.strftime('%b')}",
                    start_dt=cursor,
                    end_dt=nxt,
                )
            )
            cursor = nxt
        return buckets

    if granularity == AnalyticsGranularityEnum.WEEK:
        cursor = _start_of_week(effective_start)
        end_limit = _start_of_week(effective_end)
        buckets = []
        while cursor <= end_limit:
            nxt = cursor + timedelta(days=7)
            buckets.append(
                TimeBucket(
                    key=cursor.strftime("%Y-%m-%d"),
                    label=f"{cursor.day} {cursor.strftime('%b')}",
                    start_dt=cursor,
                    end_dt=nxt,
                )
            )
            cursor = nxt
        return buckets

    if granularity == AnalyticsGranularityEnum.MONTH:
        cursor = _start_of_month(effective_start)
        end_limit = _start_of_month(effective_end)
        buckets = []
        while cursor <= end_limit:
            nxt = _next_month(cursor)
            buckets.append(
                TimeBucket(
                    key=cursor.strftime("%Y-%m"),
                    label=cursor.strftime("%b %Y"),
                    start_dt=cursor,
                    end_dt=nxt,
                )
            )
            cursor = nxt
        return buckets

    raise InvalidAnalyticsFilterError(f"Unsupported granularity: '{granularity}'")


def bucket_key_for_datetime(
    dt: datetime,
    granularity: AnalyticsGranularityEnum,
) -> str:
    """Return the canonical bucket key for a timestamp and granularity."""
    utc_dt = dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    if granularity == AnalyticsGranularityEnum.DAY:
        return utc_dt.strftime("%Y-%m-%d")
    if granularity == AnalyticsGranularityEnum.WEEK:
        return _start_of_week(utc_dt).strftime("%Y-%m-%d")
    if granularity == AnalyticsGranularityEnum.MONTH:
        return utc_dt.strftime("%Y-%m")
    raise InvalidAnalyticsFilterError(f"Unsupported granularity: '{granularity}'")


def map_values_to_chart_points(
    buckets: list[TimeBucket],
    values_by_key: dict[str, float],
) -> list[ChartPoint]:
    """
    Map aggregated bucket values onto ChartPoint items.
    Empty buckets retain value=None (data gap), never synthetic zero.
    """
    return [
        ChartPoint(
            date=bucket.key,
            label=bucket.label,
            value=values_by_key.get(bucket.key, None),
        )
        for bucket in buckets
    ]
