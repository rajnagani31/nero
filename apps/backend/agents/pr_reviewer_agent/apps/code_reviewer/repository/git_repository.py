import logging
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from apps.backend.agents.pr_reviewer_agent.apps.llm_provider.model.user_ai_quota import UserAIQuota
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.pull_request import (
    PullRequest,
)
from sqlalchemy import select
from sqlalchemy import case, func, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.repository import (
    Repository,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.schema.pr_schema import (
    PullRequestData,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_job import (
    ReviewJob,
    ReviewJobStatusEnum,
)
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.model.review_file_result import (
    ReviewFileResult,
)


class RepositoryAlreadyLinked(Exception):
    """An existing link cannot be transferred by an installation callback."""


class CodeReviewRepository:
    def __init__(self, session_factory):
        self.session_factory = session_factory

    def save_pull_request(self, pr_data: PullRequestData):
        session = self.session_factory()

        try:
            # breakpoint()
            repo = self.get_or_create_repository(session, pr_data)
            repo_id = repo.id
            pr_number = pr_data.pr_number
            pr = self.get_pull_request(session, repo_id, pr_number)

            if pr:
                pr.commit_sha = pr_data.commit_sha
                pr.state = pr_data.state
                pr.title = pr_data.title
                pr.pr_action = pr_data.pr_action
                pr.description = pr_data.description
                pr.closed_at = pr_data.closed_at
                pr.merged_at = pr_data.merged_at

            else:

                pr = PullRequest(
                    repo_id=repo.id,
                    user_id=repo.user_id,
                    pr_number=pr_data.pr_number,
                    commit_sha=pr_data.commit_sha,
                    author=pr_data.author,
                    state=pr_data.state,
                    pr_action=pr_data.pr_action,
                    title=pr_data.title,
                    description=pr_data.description,
                    source_branch=pr_data.source_branch,
                    target_branch=pr_data.target_branch,
                    url=pr_data.url,
                    closed_at=pr_data.closed_at,
                    merged_at=pr_data.merged_at,
                )

                session.add(pr)
                session.flush()

            if pr_data.review_job is not None:
                user_tier = "free"
                if pr.user_id:
                    user_quota = session.execute(
                        select(UserAIQuota).where(UserAIQuota.user_id == pr.user_id)
                    ).scalar_one_or_none()
                    if user_quota:
                        user_tier = user_quota.tier or "free"

                review_job = ReviewJob(
                    pr_id=pr.id,
                    status=pr_data.review_job.status,
                    attempts=pr_data.review_job.attempts,
                    total_files=pr_data.review_job.total_files,
                    processed_files=pr_data.review_job.processed_files,
                    queued_at=pr_data.review_job.queued_at,
                    base_sha=pr_data.review_job.base_sha,
                    head_sha=pr_data.review_job.head_sha,
                    user_tier=user_tier,
                )
                session.add(review_job)

            session.commit()
            session.refresh(pr)
            return pr

        except Exception:
            session.rollback()
            raise

        finally:
            session.close()

    def save_installation_repositories(self, payload: dict):
        session = self.session_factory()

        try:
            installation = payload.get("installation") or {}
            installation_id = installation.get("id")
            account = installation.get("account") or {}
            github_account_id = account.get("id")
            repositories = (
                payload.get("repositories") or payload.get("repositories_added") or []
            )
            repositories_removed = payload.get("repositories_removed") or []

            action = payload.get("action")
            if action in {"deleted", "suspend"}:
                session.execute(
                    update(Repository)
                    .where(Repository.installation_id == installation_id)
                    .values(user_id=None, is_active=False, is_deleted=action == "deleted")
                )
                session.commit()
                return []

            # Only a user-scoped GitHub grant can link newly added repositories.
            saved_repositories = []
            for repository_data in repositories:
                saved_repositories.append(
                    self.upsert_repository_from_github(
                        session,
                        repository_data,
                        installation_id=installation_id,
                        github_account_id=github_account_id,
                    )
                )

            if repositories_removed:
                session.execute(
                    update(Repository)
                    .where(
                        Repository.installation_id == installation_id,
                        Repository.repo_id.in_([item["id"] for item in repositories_removed]),
                    )
                    .values(is_active=False, user_id=None)
                )

            session.commit()
            return saved_repositories

        except Exception:
            session.rollback()
            raise

        finally:
            session.close()

    def get_repository_by_github_repo_id(self, repo_id: int):
        session = self.session_factory()
        try:
            return session.execute(
                select(Repository).where(
                    Repository.repo_id == repo_id, Repository.is_active == True
                )
            ).scalar_one_or_none()
        finally:
            session.close()

    def get_or_create_repository(self, session, pr_data):
        try:
            data = pr_data
            pr_repo = session.execute(
                select(Repository).where(
                    Repository.repo_id == data.repo_id
                )
            ).scalar_one_or_none()
            if pr_repo:
                if pr_repo.installation_id != data.installation_id:
                    pr_repo.user_id = None
                self._update_repository_metadata(
                    pr_repo,
                    installation_id=data.installation_id,
                    github_account_id=data.github_account_id,
                    full_name=data.full_name,
                    owner=data.owner,
                    default_branch=data.default_branch,
                )
                return pr_repo

            # TODO : This query might be change in further away becaue create repo data when user select and able or anable repository
            pr_repo_instance = Repository(
                repo_id=data.repo_id,
                installation_id=data.installation_id,
                github_account_id=data.github_account_id,
                user_id=None,  # Only the OAuth link flow grants dashboard access.
                full_name=data.full_name,
                owner=data.owner,
                default_branch=data.default_branch,
                is_active=True,
            )

            session.add(pr_repo_instance)
            session.flush()  # gets ID without commit
            return pr_repo_instance

        except Exception as e:
            print("Repository Error:", e)
            raise

    def upsert_repository_from_github(
        self,
        session,
        repository_data: dict,
        *,
        installation_id: int | None,
        github_account_id: int | None,
        user_id: int | None = None,
    ):
        repo_id = repository_data.get("id")
        pr_repo = session.execute(
            select(Repository).where(Repository.repo_id == repo_id).with_for_update()
        ).scalar_one_or_none()

        owner_data = repository_data.get("owner") or {}
        owner = (
            owner_data.get("login")
            or repository_data.get("full_name", "").split("/")[0]
        )
        is_private = repository_data.get("private", False)

        if pr_repo:
            if user_id is not None and pr_repo.user_id not in (None, user_id):
                raise RepositoryAlreadyLinked
            if pr_repo.installation_id != installation_id:
                pr_repo.user_id = None
            self._update_repository_metadata(
                pr_repo,
                installation_id=installation_id,
                github_account_id=github_account_id,
                user_id=user_id,
                full_name=repository_data.get("full_name"),
                owner=owner,
                default_branch=repository_data.get("default_branch"),
                is_private=is_private,
            )
            pr_repo.is_active = True
            pr_repo.is_deleted = False
            return pr_repo

        pr_repo = Repository(
            repo_id=repo_id,
            installation_id=installation_id,
            github_account_id=github_account_id,
            user_id=user_id if user_id is not None else None,
            full_name=repository_data.get("full_name"),
            owner=owner,
            default_branch=repository_data.get("default_branch"),
            is_private=is_private,
            is_active=True,
        )
        session.add(pr_repo)
        session.flush()
        return pr_repo

    def sync_user_installation_repositories(
        self,
        repositories_data: list[dict],
        *,
        installation_id: int,
        user_id: int,
    ) -> list[Repository]:
        session = self.session_factory()
        try:
            # Reconnecting with reduced GitHub access must also remove stale links.
            session.execute(
                update(Repository)
                .where(
                    Repository.installation_id == installation_id,
                    Repository.user_id == user_id,
                    Repository.repo_id.not_in([repo["id"] for repo in repositories_data]),
                )
                .values(user_id=None)
            )
            saved_repositories = []
            for repo_data in repositories_data:
                saved_repositories.append(
                    self.upsert_repository_from_github(
                        session,
                        repo_data,
                        installation_id=installation_id,
                        github_account_id=(repo_data.get("owner") or {}).get("id"),
                        user_id=user_id,
                    )
                )
            session.commit()
            for repo in saved_repositories:
                session.refresh(repo)
            return saved_repositories
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def get_user_repositories(self, user_id: int) -> list[Repository]:
        session = self.session_factory()
        try:
            return list(
                session.execute(
                    select(Repository).where(
                        Repository.user_id == user_id,
                        Repository.is_active.is_(True),
                        Repository.is_deleted.is_not(True),
                    ).order_by(Repository.full_name)
                ).scalars().all()
            )
        finally:
            session.close()

    def _update_repository_metadata(
        self,
        repository: Repository,
        *,
        installation_id: int | None = None,
        github_account_id: int | None = None,
        user_id: int | None = None,
        full_name: str | None = None,
        owner: str | None = None,
        default_branch: str | None = None,
        is_private: bool | None = None,
    ) -> None:
        if installation_id is not None:
            repository.installation_id = installation_id
        if github_account_id is not None:
            repository.github_account_id = github_account_id
        if user_id is not None:
            repository.user_id = user_id
        if full_name:
            repository.full_name = full_name
        if owner:
            repository.owner = owner
        if default_branch:
            repository.default_branch = default_branch
        if is_private is not None:
            repository.is_private = is_private

    def get_pull_request(self, session, repo_id, pr_number):
        try:
            pr_instance = session.execute(
                select(PullRequest).where(
                    PullRequest.repo_id == repo_id, PullRequest.pr_number == pr_number
                )
            ).scalar_one_or_none()

            return pr_instance

        except Exception as e:
            raise RuntimeError(f"ERROR {e}") from e

    def get_pull_request_review_context(self, pr_id: int):
        session = self.session_factory()
        try:
            pr = session.execute(
                select(PullRequest).where(PullRequest.id == pr_id)
            ).scalar_one_or_none()
            if pr is None:
                return None

            repository = session.execute(
                select(Repository).where(Repository.id == pr.repo_id)
            ).scalar_one_or_none()
            if repository is None:
                return None

            return {
                "pull_request_id": pr.id,
                "pull_number": pr.pr_number,
                "repository_id": repository.id,
                "github_repo_id": repository.repo_id,
                "full_name": repository.full_name,
                "owner": repository.owner,
                "repo": (
                    repository.full_name.split("/", 1)[1]
                    if "/" in repository.full_name
                    else repository.full_name
                ),
                "installation_id": repository.installation_id,
            }

        finally:
            session.close()

    def get_review_job_context(self, review_job_id: int):
        session = self.session_factory()
        try:
            review_job = session.execute(
                select(ReviewJob).where(ReviewJob.id == review_job_id)
            ).scalar_one_or_none()
            if review_job is None:
                return None

            context = self.get_pull_request_review_context(review_job.pr_id)
            if context is None:
                return None

            context["review_job_id"] = review_job.id
            context["review_job_status"] = review_job.status
            context["user_tier"] = review_job.user_tier
            context["base_sha"] = review_job.base_sha
            context["head_sha"] = review_job.head_sha
            context["review_status"] = review_job.review_status
            context["github_review_id"] = review_job.github_review_id
            context["reviewed_commit_sha"] = review_job.reviewed_commit_sha
            context["delivery_error"] = review_job.delivery_error
            return context
        finally:
            session.close()

    def get_latest_queued_review_job_id(self, pr_id: int) -> int | None:
        session = self.session_factory()
        try:
            return session.execute(
                select(ReviewJob.id)
                .where(
                    ReviewJob.pr_id == pr_id,
                    ReviewJob.status == ReviewJobStatusEnum.QUEUED,
                )
                .order_by(ReviewJob.queued_at.desc(), ReviewJob.id.desc())
                .limit(1)
            ).scalar_one_or_none()
        finally:
            session.close()

    def mark_review_job_running(self, review_job_id: int) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(ReviewJob.id == review_job_id)
                .values(
                    status=ReviewJobStatusEnum.RUNNING,
                    started_at=func.now(),
                    finished_at=None,
                    attempts=ReviewJob.attempts + 1,
                    error_code=None,
                    processed_files=0,
                    final_review_json=None,
                )
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def set_review_job_total_files(self, review_job_id: int, total_files: int) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(ReviewJob.id == review_job_id)
                .values(total_files=total_files, processed_files=0)
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def increment_processed_files(self, review_job_id: int) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(ReviewJob.id == review_job_id)
                .values(
                    processed_files=case(
                        (
                            ReviewJob.processed_files < ReviewJob.total_files,
                            ReviewJob.processed_files + 1,
                        ),
                        else_=ReviewJob.processed_files,
                    )
                )
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def mark_review_job_succeeded(
        self,
        review_job_id: int,
        final_review: dict,
        *,
        status: ReviewJobStatusEnum = ReviewJobStatusEnum.SUCCEEDED,
        primary_provider: str | None = None,
        model_name: str | None = None,
        fallback_used: bool = False,
        fallback_reason: str | None = None,
        total_prompt_tokens: int = 0,
        total_completion_tokens: int = 0,
        total_tokens: int = 0,
        total_latency_ms: int = 0,
        credits_deducted: Decimal = Decimal("0.0000"),
    ) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(ReviewJob.id == review_job_id)
                .values(
                    status=status,
                    processed_files=ReviewJob.total_files,
                    finished_at=func.now(),
                    error_code=None,
                    final_review_json=final_review,
                    primary_provider=primary_provider,
                    model_name=model_name,
                    fallback_used=fallback_used,
                    fallback_reason=(fallback_reason[:255] if fallback_reason else None),
                    total_prompt_tokens=total_prompt_tokens,
                    total_completion_tokens=total_completion_tokens,
                    total_tokens=total_tokens,
                    total_latency_ms=total_latency_ms,
                    credits_deducted=credits_deducted,
                )
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def mark_review_job_failed(self, review_job_id: int, error_code: str) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(ReviewJob.id == review_job_id)
                .values(
                    status=ReviewJobStatusEnum.FAILED,
                    finished_at=func.now(),
                    error_code=error_code[:64],
                )
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def save_file_review_result(
        self,
        *,
        review_job_id: int,
        filename: str,
        status: str,
        findings: list,
        summary: str,
        metadata: dict | None = None,
        provider_used: str | None = None,
        model_used: str | None = None,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        latency_ms: int = 0,
        attempts: int = 1,
    ) -> None:
        session = self.session_factory()
        try:
            stmt = insert(ReviewFileResult).values(
                job_id=review_job_id,
                filename=filename,
                status=status,
                attempts=attempts,
                findings_json=findings,
                summary=summary,
                metadata_json=metadata or {},
                provider_used=provider_used,
                model_used=model_used,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                latency_ms=latency_ms,
            )
            stmt = stmt.on_conflict_do_update(
                constraint="uq_review_file_results_job_file",
                set_={
                    "status": stmt.excluded.status,
                    "attempts": ReviewFileResult.attempts + 1,
                    "findings_json": stmt.excluded.findings_json,
                    "summary": stmt.excluded.summary,
                    "metadata_json": stmt.excluded.metadata_json,
                    "provider_used": stmt.excluded.provider_used,
                    "model_used": stmt.excluded.model_used,
                    "prompt_tokens": stmt.excluded.prompt_tokens,
                    "completion_tokens": stmt.excluded.completion_tokens,
                    "latency_ms": stmt.excluded.latency_ms,
                    "updated_at": func.now(),
                },
            )
            session.execute(stmt)
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def queue_file_review_results(self, review_job_id: int, filenames: list[str]) -> None:
        """Pre-registers changed files in queued status."""
        session = self.session_factory()
        try:
            for fname in filenames:
                stmt = insert(ReviewFileResult).values(
                    job_id=review_job_id,
                    filename=fname,
                    status="queued",
                    attempts=1,
                    findings_json=[],
                    summary="",
                    metadata_json={},
                ).on_conflict_do_nothing(
                    constraint="uq_review_file_results_job_file"
                )
                session.execute(stmt)
            session.commit()
        except Exception:
            session.rollback()
        finally:
            session.close()

    def mark_file_review_processing(self, review_job_id: int, filename: str) -> None:
        """Marks a file as currently processing by a worker."""
        session = self.session_factory()
        try:
            stmt = insert(ReviewFileResult).values(
                job_id=review_job_id,
                filename=filename,
                status="processing",
                attempts=1,
                findings_json=[],
                summary="",
                metadata_json={},
            ).on_conflict_do_update(
                constraint="uq_review_file_results_job_file",
                set_={
                    "status": "processing",
                    "updated_at": func.now(),
                },
            )
            session.execute(stmt)
            session.commit()
        except Exception:
            session.rollback()
        finally:
            session.close()

    def get_review_job_by_id(self, review_job_id: int) -> ReviewJob | None:
        session = self.session_factory()
        try:
            return session.execute(
                select(ReviewJob).where(ReviewJob.id == review_job_id)
            ).scalar_one_or_none()
        finally:
            session.close()

    def get_posted_review_for_commit(
        self, pr_id: int, commit_sha: str
    ) -> ReviewJob | None:
        session = self.session_factory()
        try:
            return session.execute(
                select(ReviewJob)
                .where(
                    ReviewJob.pr_id == pr_id,
                    ReviewJob.review_status == "REVIEW_POSTED",
                    (
                        (ReviewJob.reviewed_commit_sha == commit_sha)
                        | (ReviewJob.head_sha == commit_sha)
                    ),
                    ReviewJob.github_review_id.isnot(None),
                )
                .order_by(ReviewJob.id.desc())
                .limit(1)
            ).scalar_one_or_none()
        finally:
            session.close()

    def is_review_already_posted(self, pr_id: int, commit_sha: str) -> bool:
        return self.get_posted_review_for_commit(pr_id, commit_sha) is not None

    def mark_review_job_delivered(
        self, review_job_id: int, github_review_id: int, commit_sha: str
    ) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(ReviewJob.id == review_job_id)
                .values(
                    review_status="REVIEW_POSTED",
                    github_review_id=github_review_id,
                    reviewed_commit_sha=commit_sha,
                    delivery_error=None,
                )
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def mark_review_job_delivery_failed(
        self, review_job_id: int, error_message: str
    ) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(ReviewJob.id == review_job_id)
                .values(
                    review_status="DELIVERY_FAILED",
                    delivery_error=error_message[:512],
                )
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def mark_review_job_skipped_duplicate(
        self,
        review_job_id: int,
        commit_sha: str,
        existing_github_review_id: int | None = None,
    ) -> None:
        session = self.session_factory()
        try:
            session.execute(
                update(ReviewJob)
                .where(
                    ReviewJob.id == review_job_id,
                    (ReviewJob.review_status != "REVIEW_POSTED")
                    | (ReviewJob.review_status.is_(None)),
                )
                .values(
                    review_status="SKIPPED_DUPLICATE",
                    reviewed_commit_sha=commit_sha,
                    github_review_id=existing_github_review_id,
                )
            )
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()


    def record_quota_usage_for_job(
        self, review_job_id: int, credits_to_deduct: Decimal = Decimal("0.0000")
    ) -> Decimal:
        """
        Concurrency-safe quota deduction using row-level locking (with_for_update).
        Resets monthly counters when 30-day period expires.
        Returns the exact Decimal amount deducted.
        """
        actual_deducted = Decimal("0.0000")
        session = self.session_factory()
        try:
            job = session.execute(
                select(ReviewJob).where(ReviewJob.id == review_job_id)
            ).scalar_one_or_none()
            if not job:
                return actual_deducted

            # Idempotency check: if already deducted for this job, do not charge again
            if job.credits_deducted and job.credits_deducted > Decimal("0.0000"):
                return job.credits_deducted

            pr = session.execute(
                select(PullRequest).where(PullRequest.id == job.pr_id)
            ).scalar_one_or_none()
            if not pr or not pr.user_id:
                return actual_deducted

            now = datetime.now(timezone.utc)

            quota = session.execute(
                select(UserAIQuota)
                .where(UserAIQuota.user_id == pr.user_id)
                .with_for_update()
            ).scalar_one_or_none()

            if not quota:
                try:
                    quota = UserAIQuota(
                        user_id=pr.user_id,
                        tier=job.user_tier or "free",
                        monthly_pr_quota=15,
                        prs_reviewed_this_month=1,
                        credit_balance=Decimal("0.00"),
                        period_start=now,
                        period_end=now + timedelta(days=30),
                    )
                    session.add(quota)
                    session.commit()
                    return actual_deducted
                except IntegrityError:
                    session.rollback()
                    quota = session.execute(
                        select(UserAIQuota)
                        .where(UserAIQuota.user_id == pr.user_id)
                        .with_for_update()
                    ).scalar_one_or_none()
                    if not quota:
                        return actual_deducted

            period_end = quota.period_end
            if period_end:
                if period_end.tzinfo is None:
                    period_end = period_end.replace(tzinfo=timezone.utc)
                if now >= period_end:
                    quota.period_start = now
                    quota.period_end = now + timedelta(days=30)
                    quota.prs_reviewed_this_month = 0

            quota.prs_reviewed_this_month += 1

            if credits_to_deduct > 0 and quota.credit_balance > 0:
                actual_deducted = min(quota.credit_balance, credits_to_deduct)
                quota.credit_balance -= actual_deducted

            session.commit()
            return actual_deducted
        except Exception:
            session.rollback()
            logging.getLogger(__name__).warning("Failed to record quota usage for job %s", review_job_id, exc_info=True)
            return actual_deducted
        finally:
            session.close()
