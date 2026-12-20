from collections import defaultdict

from ..core.enums import AnalyticsGranularityEnum
from ..repository import AnalyticsRepository
from ..schema import (
    AnalyticsFilterParams,
    BugsCaughtPanelData,
    ChartPoint,
    RepoMetricItem,
    SeverityBreakdown,
)
from .bucketing import TOP_REPOS_LIMIT, TimeBucket, bucket_key_for_datetime


def build_bugs_caught_panel(
    repo: AnalyticsRepository,
    filters: AnalyticsFilterParams,
    buckets: list[TimeBucket],
    granularity: AnalyticsGranularityEnum,
    repo_map: dict[int, str],
) -> BugsCaughtPanelData:
    """
    Build KPI 2 (Bugs Caught) stacked severity timeseries, severity breakdown,
    and top repositories with most unique bugs across re-reviews.
    """
    severities = filters.resolved_severities
    rows = repo.list_findings_with_pr(filters, severities)

    # Deduplicate findings across re-reviews of the same PR
    seen_keys: set[tuple[int, str, int, str, str, str]] = set()
    unique_findings = []
    for finding, report, pr in rows:
        sev_val = (
            finding.severity.value
            if hasattr(finding.severity, "value")
            else str(finding.severity)
        ).lower()
        cat_val = (
            finding.category.value
            if hasattr(finding.category, "value")
            else str(finding.category)
        ).lower()
        dedup_key = (
            pr.id,
            finding.file_path.strip(),
            int(finding.line_start),
            sev_val,
            cat_val,
            finding.title.strip().lower(),
        )
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)
        unique_findings.append((finding, report, pr, sev_val))

    bucket_counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    severity_totals: dict[str, int] = defaultdict(int)
    repo_totals: dict[int, int] = defaultdict(int)

    for finding, report, pr, sev_val in unique_findings:
        severity_totals[sev_val] += 1
        if pr.repo_id is not None:
            repo_totals[pr.repo_id] += 1

        ts = finding.created_at or report.created_at or pr.created_at
        if ts is not None:
            key = bucket_key_for_datetime(ts, granularity)
            bucket_counts[key][sev_val] += 1

    series: list[ChartPoint] = []
    for bucket in buckets:
        counts = bucket_counts.get(bucket.key)
        if not counts:
            series.append(ChartPoint(date=bucket.key, label=bucket.label, value=None))
            continue

        total = sum(counts.values())
        series.append(
            ChartPoint(
                date=bucket.key,
                label=bucket.label,
                value=float(total),
                critical=counts.get("critical", 0),
                high=counts.get("high", 0),
                medium=counts.get("medium", 0),
                low=counts.get("low", 0),
                info=counts.get("info", 0),
            )
        )

    breakdown = SeverityBreakdown(
        critical=severity_totals.get("critical", 0),
        high=severity_totals.get("high", 0),
        medium=severity_totals.get("medium", 0),
        low=severity_totals.get("low", 0),
        info=severity_totals.get("info", 0),
    )

    top_repos = [
        RepoMetricItem(
            repo_name=repo_map.get(rid, f"repo-{rid}"),
            value=float(count),
            unit=" bugs",
        )
        for rid, count in sorted(
            repo_totals.items(), key=lambda item: (-item[1], item[0])
        )[:TOP_REPOS_LIMIT]
    ]

    return BugsCaughtPanelData(
        series=series,
        top_repos=top_repos,
        severity_breakdown=breakdown,
        severity=breakdown,
    )
