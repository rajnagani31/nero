import json
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, PositiveInt
from redis.asyncio import Redis
from redis.exceptions import RedisError

from apps.backend.bot.application import config
from apps.backend.bot.application.core.database import SessionLocal
from apps.backend.bot.application.dependencies.auth import get_current_user_from_db
from apps.backend.bot.application.service.auth_service import AuthenticatedPrincipal
from apps.backend.shared.auth import UserPrincipal, get_current_user_from_token
from ..repository.git_repository import CodeReviewRepository, RepositoryAlreadyLinked
from ..service.git_service import CodeReviewService
from ..service.github_link import GitHubLink, LinkDenied
from ..service.pr_resolver import PrResolver
from ..tasks import review_pull_request
from ..webhook.verify_signature import verify_signature


router = APIRouter()


def get_code_review_service():
    return CodeReviewService(CodeReviewRepository(SessionLocal))


def github_service():
    return CodeReviewRepository(SessionLocal)


@router.get("/health-neroai")
async def health_neroai_check(current_user = Depends(get_current_user_from_token)):
    return {
        "status": "success",
        "data": current_user
    }

@router.post("/webhook/github")
async def github_webhook(
    request: Request,
    code_review_service: CodeReviewService = Depends(get_code_review_service),
):
    payload = await request.body()

    if not config.GITHUB_WEBHOOK_SECRET:
        raise HTTPException(
            status_code=500, detail="GitHub webhook secret is not configured"
        )

    if not verify_signature(request.headers, payload, config.GITHUB_WEBHOOK_SECRET):
        raise HTTPException(status_code=401, detail="Invalid signature")

    github_event = request.headers.get("X-GitHub-Event")
    if github_event not in {"installation", "installation_repositories", "pull_request"}:
        return {"status": "ignored"}
    try:
        payload_dict = json.loads(payload)
    except ValueError as exc:
        raise HTTPException(400, "Invalid webhook JSON") from exc
    if not isinstance(payload_dict, dict):
        raise HTTPException(400, "Expected a webhook object")
    installation = payload_dict.get("installation")
    if not isinstance(installation, dict) or not installation.get("id"):
        raise HTTPException(400, "Missing installation")
    if github_event == "pull_request" and not isinstance(payload_dict.get("pull_request"), dict):
        raise HTTPException(400, "Missing pull request")
    if github_event in {"installation", "installation_repositories"}:
        repositories = code_review_service.process_installation_webhook(
            payload=payload_dict
        )
        return {"status": "installation received", "repositories": len(repositories)}

    resolver = PrResolver()
    action = resolver.resolver(payload=payload_dict)
    pull_request = code_review_service.process_webhook(payload=payload_dict, action=action)
    review_job_id = None

    if pull_request is not None:
        review_job_id = code_review_service.repository.get_latest_queued_review_job_id(
            pull_request.id
        )
        if review_job_id is not None:
            review_pull_request.delay(review_job_id) # type:ignore

    return {"status": "webhook received", "review_job_id": review_job_id}


@router.get("/items/")
async def read_items(
    q: str | None = None,
    current_user: UserPrincipal = Depends(get_current_user_from_token),
):
    results = {
        "authenticated_user_id": current_user.id,
        "items": [{"item_id": "Foo"}, {"item_id": "Bar"}],
    }
    if q:
        results.update({"q": q})
    return results


class InstallationRequest(BaseModel):
    state: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    installation_id: PositiveInt = Field(le=2**63 - 1)


class AuthorizationRequest(BaseModel):
    state: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    code: str = Field(min_length=1, max_length=512)


def registered_user(user: AuthenticatedPrincipal = Depends(get_current_user_from_db)):
    if user.user_type == "guest" or not user.session_id:
        raise HTTPException(403, "Sign in before connecting GitHub.")
    return user


async def github_link(response: Response, user: AuthenticatedPrincipal = Depends(registered_user)):
    response.headers["Cache-Control"] = "no-store"
    if not GitHubLink.configured():
        raise HTTPException(503, "GitHub App credentials are incomplete.")
    try:
        async with Redis.from_url(config.REDIS_URL, socket_timeout=5) as store:
            yield GitHubLink(user, store)
    except RedisError as exc:
        raise HTTPException(503, "GitHub connection storage is unavailable.") from exc
    except LinkDenied as exc:
        raise HTTPException(403, str(exc)) from exc


Link = Annotated[GitHubLink, Depends(github_link)]


@router.get("/github/install")
@router.get("/github/installations")
async def get_github_install(link: Link):
    return {"url": await link.installation_url()}


@router.post("/github/authorize")
async def authorize_installation(body: InstallationRequest, link: Link):
    return {"url": await link.authorization_url(body.state, body.installation_id)}


@router.post("/github/callback")
async def github_callback(
    body: AuthorizationRequest,
    link: Link,
    current_user: AuthenticatedPrincipal = Depends(registered_user),
    repository: CodeReviewRepository = Depends(github_service),
):
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            installation_id, repos = await link.verify(body.state, body.code, client)
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        raise HTTPException(502, "Unable to verify GitHub access. Please reconnect.") from exc
    try:
        saved = repository.sync_user_installation_repositories(
            repos, installation_id=installation_id, user_id=current_user.id
        )
    except RepositoryAlreadyLinked as exc:
        raise HTTPException(409, "A repository is already linked to another account.") from exc
    return {"success": True, "installation_id": installation_id, "repository_count": len(saved)}


@router.get("/github/repositories")
@router.get("/repositories")
async def get_github_repositories(
    current_user: AuthenticatedPrincipal = Depends(registered_user),
    code_review_service: CodeReviewService = Depends(get_code_review_service),
):
    """
    Return all connected GitHub repositories for the authenticated NeroAI user.
    """
    user_repos = code_review_service.repository.get_user_repositories(current_user.id)
    return {
        "repositories": [
            {
                "id": repo.id,
                "repo_id": repo.repo_id,
                "installation_id": repo.installation_id,
                "github_account_id": repo.github_account_id,
                "user_id": repo.user_id,
                "full_name": repo.full_name,
                "owner": repo.owner,
                "default_branch": repo.default_branch,
                "is_private": getattr(repo, "is_private", False),
                "is_active": repo.is_active,
            }
            for repo in user_repos
        ]
    }


