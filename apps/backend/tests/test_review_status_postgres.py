"""Run against a PostgreSQL test database migrated with alembic upgrade head."""

import os

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.pull_request import PullRequest
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_job import (
    ReviewJob,
    ReviewJobStatusEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.repository.git_repository import (
    CodeReviewRepository,
)
from apps.backend.bot.application import model  # noqa: F401 - registers user_details for PullRequest


def test_partial_review_persists_on_migrated_postgres():
    url = os.getenv("TEST_POSTGRES_URL")
    if not url:
        pytest.skip("Set TEST_POSTGRES_URL to a migrated PostgreSQL test database")

    engine = create_engine(url)
    try:
        with engine.connect() as connection:
            # Keep repository commits inside a transaction rolled back on disconnect.
            connection.begin()
            sessions = sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
            with sessions.begin() as session:
                pr = PullRequest(
                    title="Partial review",
                    source_branch="dev",
                    target_branch="main",
                    url="https://example.org/pr/1",
                )
                session.add(pr)
                session.flush()
                job = ReviewJob(pr_id=pr.id, total_files=2)
                session.add(job)
                session.flush()
                job_id = job.id

            result = {"reviewed_files": 1, "total_files": 2}
            CodeReviewRepository(sessions).mark_review_job_succeeded(
                job_id, result, status=ReviewJobStatusEnum.PARTIALLY_SUCCEEDED
            )
            with sessions() as session:
                saved = session.get(ReviewJob, job_id)
                assert saved.status is ReviewJobStatusEnum.PARTIALLY_SUCCEEDED
                assert saved.final_review_json == result
                assert saved.processed_files == 2
    finally:
        engine.dispose()
