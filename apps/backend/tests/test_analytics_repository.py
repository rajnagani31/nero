from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import BigInteger, Column, Table, create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker

from apps.backend.bot.application.core.database import Base
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.repository import (
    Repository,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.pull_request import (
    PullRequest,
    PRStateEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_job import (
    ReviewJob,
    ReviewJobStatusEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_report import (
    ReviewReport,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_finding import (
    FindingCategoryEnum,
    FindingSeverityEnum,
    ReviewFinding,
)
from apps.backend.agents.pr_reviewer_agent.apps.analytics.core.enums import (
    Kpi1MetricEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.analytics.core.exceptions import (
    InvalidAnalyticsFilterError,
)
from apps.backend.agents.pr_reviewer_agent.apps.analytics.schema import (
    AnalyticsFilterParams,
)
from apps.backend.agents.pr_reviewer_agent.apps.analytics.service import (
    AnalyticsService,
)


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(type_, compiler, **kwargs):
    return "JSON"


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    if "user_details" not in Base.metadata.tables:
        Table("user_details", Base.metadata, Column("id", BigInteger, primary_key=True))

    tables = [
        Base.metadata.tables["user_details"],
        Repository.__table__,
        PullRequest.__table__,
        ReviewJob.__table__,
        ReviewReport.__table__,
        ReviewFinding.__table__,
    ]
    Base.metadata.create_all(bind=engine, tables=tables)
    SessionLocal = sessionmaker(bind=engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _seed_sample_data(db):
    now = datetime.now(timezone.utc)
    repo1 = Repository(id=1, repo_id=101, full_name="raj/nero", owner="raj")
    repo2 = Repository(id=2, repo_id=102, full_name="raj/fastapi", owner="raj")
    db.add_all([repo1, repo2])

    pr1 = PullRequest(
        id=1,
        repo_id=1,
        pr_number=10,
        author="raj",
        state=PRStateEnum.MERGED,
        title="Add analytics",
        source_branch="feat/a",
        target_branch="develop",
        url="https://github.com/raj/nero/pull/10",
        created_at=now - timedelta(days=5),
        merged_at=now - timedelta(days=3),
    )
    pr2 = PullRequest(
        id=2,
        repo_id=2,
        pr_number=20,
        author="alice",
        state=PRStateEnum.OPEN,
        title="Fix lint",
        source_branch="fix/b",
        target_branch="develop",
        url="https://github.com/raj/fastapi/pull/20",
        created_at=now - timedelta(days=2),
    )
    # Previous period PR (40 days ago)
    pr_prev = PullRequest(
        id=3,
        repo_id=1,
        pr_number=5,
        author="raj",
        state=PRStateEnum.MERGED,
        title="Old PR",
        source_branch="old",
        target_branch="develop",
        url="https://github.com/raj/nero/pull/5",
        created_at=now - timedelta(days=40),
        merged_at=now - timedelta(days=34),
    )
    db.add_all([pr1, pr2, pr_prev])

    # pr1 has 2 succeeded reviews (tests deduplication + avg_reviews_per_pr = 2.0)
    # pr2 has only a failed review (excluded from reviewed PRs)
    job1 = ReviewJob(
        id=1,
        pr_id=1,
        status=ReviewJobStatusEnum.SUCCEEDED,
        queued_at=now - timedelta(days=5),
    )
    job1_rerun = ReviewJob(
        id=4,
        pr_id=1,
        status=ReviewJobStatusEnum.SUCCEEDED,
        queued_at=now - timedelta(days=4),
    )
    job2 = ReviewJob(
        id=2,
        pr_id=2,
        status=ReviewJobStatusEnum.FAILED,
        queued_at=now - timedelta(days=2),
    )
    job_prev = ReviewJob(
        id=3,
        pr_id=3,
        status=ReviewJobStatusEnum.SUCCEEDED,
        queued_at=now - timedelta(days=40),
    )
    db.add_all([job1, job1_rerun, job2, job_prev])

    rep1 = ReviewReport(
        id=1,
        pr_id=1,
        risk_score=4.5,
        totals_json={"bug": 2, "critical": 1, "high": 0},
        model_info_json={},
        created_at=now - timedelta(days=5),
    )
    rep_prev = ReviewReport(
        id=2,
        pr_id=3,
        risk_score=2.0,
        totals_json={"bug": 1, "critical": 0, "high": 0},
        model_info_json={},
        created_at=now - timedelta(days=40),
    )
    db.add_all([rep1, rep_prev])

    # 3 findings on pr1, 1 finding on pr_prev
    findings = [
        ReviewFinding(
            id=1,
            report_id=1,
            file_path="a.py",
            line_start=1,
            severity=FindingSeverityEnum.CRITICAL,
            category=FindingCategoryEnum.BUG,
            title="Bug 1",
            summary="Bug 1 summary",
        ),
        ReviewFinding(
            id=2,
            report_id=1,
            file_path="b.py",
            line_start=2,
            severity=FindingSeverityEnum.MEDIUM,
            category=FindingCategoryEnum.BUG,
            title="Bug 2",
            summary="Bug 2 summary",
        ),
        ReviewFinding(
            id=3,
            report_id=1,
            file_path="c.py",
            line_start=3,
            severity=FindingSeverityEnum.LOW,
            category=FindingCategoryEnum.STYLE,
            title="Style 1",
            summary="Style summary",
        ),
        ReviewFinding(
            id=4,
            report_id=2,
            file_path="old.py",
            line_start=1,
            severity=FindingSeverityEnum.LOW,
            category=FindingCategoryEnum.BUG,
            title="Old bug",
            summary="Old summary",
        ),
    ]
    db.add_all(findings)
    db.commit()


def test_stats_computes_shared_summary_metrics_and_deltas(db_session):
    _seed_sample_data(db_session)
    service = AnalyticsService(db_session)

    # Current 30d: pr1 reviewed twice (total_prs=1, total_reviews=2, avg=2.0, comments=3.0)
    # Prior 30d: pr_prev reviewed once (total_prs=1, total_reviews=1, avg=1.0, comments=1.0)
    stats = service.get_stats(AnalyticsFilterParams(period="last_30d"))
    assert stats is not None
    assert stats.total_prs == 1
    assert stats.total_reviews == 2
    assert stats.avg_reviews_per_pr == 2.0
    assert stats.median_comments_per_pr == 3.0
    assert stats.mean_comments_per_pr == 3.0
    assert stats.prs_delta_pct == "±0%"
    assert stats.reviews_delta_pct == "+100%"
    assert stats.avg_reviews_delta_pct == "+100%"
    assert stats.median_comments_delta_pct == "+200%"
    assert stats.mean_comments_delta_pct == "+200%"
    assert stats.bugs_caught == 3
    assert stats.bugs_delta_pct == "+200%"
    assert stats.merge_time_delta_pct == "-67%"
    assert stats.is_small_sample is True

    # Filter to repo 2 (only failed review job, no activity) -> returns None
    repo2_stats = service.get_stats(
        AnalyticsFilterParams(period="last_30d", repo_ids="2")
    )
    assert repo2_stats is None


def test_stats_returns_none_when_period_has_no_data(db_session):
    service = AnalyticsService(db_session)
    stats = service.get_stats(AnalyticsFilterParams(period="last_30d"))
    assert stats is None


def test_charts_buckets_represent_gaps_as_none(db_session):
    service = AnalyticsService(db_session)
    charts = service.get_charts(
        AnalyticsFilterParams(period="last_7d", group_by="auto")
    )
    assert charts.group_by == "day"
    assert len(charts.prs_reviewed.series) >= 7
    assert all(pt.value is None for pt in charts.prs_reviewed.series)


def test_kpi1_prs_reviewed_all_metrics_and_top_repos(db_session):
    _seed_sample_data(db_session)
    service = AnalyticsService(db_session)

    # 1. prs_reviewed (pr1 reviewed twice -> 1 unique PR, top_repos has raj/nero with 2 reviews)
    charts_prs = service.get_charts(
        AnalyticsFilterParams(period="last_30d", metric=Kpi1MetricEnum.PRS_REVIEWED)
    )
    assert charts_prs.prs_reviewed.headline_value == 1.0
    assert len(charts_prs.prs_reviewed.top_repos) == 1
    assert charts_prs.prs_reviewed.top_repos[0].repo_name == "raj/nero"
    assert charts_prs.prs_reviewed.top_repos[0].value == 2.0
    non_null_prs = [pt.value for pt in charts_prs.prs_reviewed.series if pt.value is not None]
    assert non_null_prs == [1.0, 1.0]

    # 2. total_reviews (2 completed reviews on pr1, failed job2 excluded)
    charts_reviews = service.get_charts(
        AnalyticsFilterParams(period="last_30d", metric=Kpi1MetricEnum.TOTAL_REVIEWS)
    )
    assert charts_reviews.prs_reviewed.headline_value == 2.0

    # 3. avg_reviews_per_pr (2 / 1 = 2.0) + prs_with_most_comments populated
    charts_avg = service.get_charts(
        AnalyticsFilterParams(period="last_30d", metric=Kpi1MetricEnum.AVG_REVIEWS_PER_PR)
    )
    assert charts_avg.prs_reviewed.headline_value == 2.0
    assert len(charts_avg.prs_reviewed.prs_with_most_comments) == 1
    assert charts_avg.prs_reviewed.prs_with_most_comments[0].pr_number == 10
    assert charts_avg.prs_reviewed.prs_with_most_comments[0].comment_count == 3

    # 4. median_comments_per_pr & mean_comments_per_pr (3.0)
    charts_med = service.get_charts(
        AnalyticsFilterParams(
            period="last_30d", metric=Kpi1MetricEnum.MEDIAN_COMMENTS_PER_PR
        )
    )
    charts_mean = service.get_charts(
        AnalyticsFilterParams(
            period="last_30d", metric=Kpi1MetricEnum.MEAN_COMMENTS_PER_PR
        )
    )
    assert charts_med.prs_reviewed.headline_value == 3.0
    assert charts_mean.prs_reviewed.headline_value == 3.0


def test_unsupported_filters_raise_typed_error(db_session):
    service = AnalyticsService(db_session)

    with pytest.raises(InvalidAnalyticsFilterError, match="Unsupported period filter"):
        service.get_stats(AnalyticsFilterParams(period="unknown_range"))

    with pytest.raises(InvalidAnalyticsFilterError, match="Unsupported severity filter"):
        service.get_charts(AnalyticsFilterParams(period="last_30d", severities="bogus"))

    with pytest.raises(InvalidAnalyticsFilterError, match="Unsupported KPI 1 metric"):
        bad_params = AnalyticsFilterParams.model_construct(
            period="last_30d",
            group_by="day",
            tab="pr",
            metric="nonexistent_metric",
            aggregation="median",
        )
        service.get_charts(bad_params)


def test_kpi2_bugs_caught_deduplication_and_severity_filter(db_session):
    _seed_sample_data(db_session)
    now = datetime.now(timezone.utc)

    # Add a re-review report on pr1 with a duplicate bug + an Info finding
    rep1_rerun = ReviewReport(
        id=3,
        pr_id=1,
        risk_score=3.0,
        totals_json={"bug": 1},
        model_info_json={},
        created_at=now - timedelta(days=4),
    )
    db_session.add(rep1_rerun)
    db_session.add_all([
        ReviewFinding(
            id=5,
            report_id=3,
            file_path="a.py",
            line_start=1,
            severity=FindingSeverityEnum.CRITICAL,
            category=FindingCategoryEnum.BUG,
            title="Bug 1",
            summary="Duplicate across re-review",
            created_at=now - timedelta(days=4),
        ),
        ReviewFinding(
            id=6,
            report_id=3,
            file_path="d.py",
            line_start=10,
            severity=FindingSeverityEnum.INFO,
            category=FindingCategoryEnum.DOCS,
            title="Info note",
            summary="Excluded by default",
            created_at=now - timedelta(days=4),
        ),
    ])
    db_session.commit()

    service = AnalyticsService(db_session)

    # Default severities: critical, high, medium, low (info excluded, duplicate Bug 1 counted once)
    default_charts = service.get_charts(AnalyticsFilterParams(period="last_30d"))
    bugs = default_charts.bugs_caught
    assert bugs.severity_breakdown.critical == 1
    assert bugs.severity_breakdown.medium == 1
    assert bugs.severity_breakdown.low == 1
    assert bugs.severity_breakdown.info == 0
    assert bugs.top_repos[0].repo_name == "raj/nero"
    assert bugs.top_repos[0].value == 3.0
    assert bugs.top_repos[0].unit == " bugs"

    # Explicit multi-select including info
    info_charts = service.get_charts(
        AnalyticsFilterParams(period="last_30d", severities="critical,info")
    )
    assert info_charts.bugs_caught.severity_breakdown.critical == 1
    assert info_charts.bugs_caught.severity_breakdown.info == 1
    assert info_charts.bugs_caught.severity_breakdown.medium == 0
