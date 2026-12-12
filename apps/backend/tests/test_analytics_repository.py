from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import BigInteger, Column, MetaData, Table, create_engine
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
        merged_at=now - timedelta(days=38),
    )
    db.add_all([pr1, pr2, pr_prev])

    job1 = ReviewJob(
        id=1,
        pr_id=1,
        status=ReviewJobStatusEnum.SUCCEEDED,
        queued_at=now - timedelta(days=5),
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
    db.add_all([job1, job2, job_prev])

    rep1 = ReviewReport(
        id=1,
        pr_id=1,
        risk_score=4.5,
        totals_json={"bug": 2, "critical": 1, "high": 0},
        model_info_json={},
        created_at=now - timedelta(days=5),
    )
    db.add(rep1)
    db.commit()


def test_stats_applies_repo_and_author_scope_against_sqlite(db_session):
    _seed_sample_data(db_session)
    service = AnalyticsService(db_session)

    # All repos, last 30d -> pr1 and pr2, only job1 succeeded, rep1 has 3 bugs
    all_stats = service.get_stats(AnalyticsFilterParams(period="last_30d"))
    assert all_stats.total_prs == 2
    assert all_stats.total_reviews == 1
    assert all_stats.bugs_caught == 3
    assert all_stats.bugs_caught_repos_count == 1
    assert all_stats.prs_delta_pct == "+100%"
    assert all_stats.reviews_delta_pct == "±0%"
    assert all_stats.is_small_sample is True

    # Filter to repo 2 (alice) -> pr2 only, 0 succeeded reviews, 0 bugs
    repo2_stats = service.get_stats(
        AnalyticsFilterParams(period="last_30d", repo_ids="2")
    )
    assert repo2_stats.total_prs == 1
    assert repo2_stats.total_reviews == 0
    assert repo2_stats.bugs_caught == 0


def test_stats_returns_zeros_without_mock_fallback_when_empty(db_session):
    service = AnalyticsService(db_session)
    stats = service.get_stats(AnalyticsFilterParams(period="last_30d"))
    assert stats.total_prs == 0
    assert stats.total_reviews == 0
    assert stats.bugs_caught == 0
    assert stats.is_small_sample is False


def test_charts_buckets_represent_gaps_as_none(db_session):
    service = AnalyticsService(db_session)
    charts = service.get_charts(
        AnalyticsFilterParams(period="last_7d", group_by="auto")
    )
    assert charts.group_by == "day"
    assert len(charts.prs_reviewed.series) >= 7
    assert all(pt.value is None for pt in charts.prs_reviewed.series)
