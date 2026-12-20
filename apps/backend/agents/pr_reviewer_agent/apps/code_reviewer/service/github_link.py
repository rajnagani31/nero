"""Verify a GitHub App installation with the installing user's OAuth grant."""
import base64
import hashlib
import re
import secrets
from urllib.parse import urlencode

import httpx
from pydantic import BaseModel, PositiveInt
from redis.asyncio import Redis

from apps.backend.bot.application import config
from apps.backend.bot.application.service.auth_service import AuthenticatedPrincipal

STATE_TTL = 600
PAGE_SIZE = 100


class LinkDenied(Exception):
    """The user must restart the connection from the dashboard."""


class GitHubGrant(BaseModel):
    installation_id: PositiveInt
    verifier: str


class GitHubLink:
    def __init__(self, user: AuthenticatedPrincipal, store: Redis) -> None:
        self.store = store
        self.prefix = f"github:{config.GITHUB_APP_ID}:{user.id}:{user.session_id}"
        self.callback = f"{config.FRONTEND_BASE_URL}/github/callback"

    @staticmethod
    def configured() -> bool:
        return bool(
            re.fullmatch(r"[a-zA-Z0-9-]+", config.GITHUB_APP_SLUG or "")
            and (config.GITHUB_APP_ID or "").isdigit()
            and config.GITHUB_CLIENT_ID
            and config.GITHUB_CLIENT_SECRET
        )

    async def installation_url(self) -> str:
        state = secrets.token_urlsafe(32)
        await self.store.set(f"{self.prefix}:install:{state}", "1", ex=STATE_TTL)
        return f"https://github.com/apps/{config.GITHUB_APP_SLUG}/installations/new?state={state}"

    async def authorization_url(self, state: str, installation_id: int) -> str:
        if not await self.store.getdel(f"{self.prefix}:install:{state}"):
            raise LinkDenied("Invalid or expired installation request.")
        grant = GitHubGrant(installation_id=installation_id, verifier=secrets.token_urlsafe(48))
        challenge = hashlib.sha256(grant.verifier.encode()).digest()
        oauth_state = secrets.token_urlsafe(32)
        await self.store.set(
            f"{self.prefix}:oauth:{oauth_state}", grant.model_dump_json(), ex=STATE_TTL
        )
        params = urlencode({
            "client_id": config.GITHUB_CLIENT_ID,
            "redirect_uri": self.callback,
            "state": oauth_state,
            "code_challenge_method": "S256",
            "code_challenge": base64.urlsafe_b64encode(challenge).rstrip(b"="),
        })
        return f"https://github.com/login/oauth/authorize?{params}"

    async def verify(self, state: str, code: str, client: httpx.AsyncClient) -> tuple[int, list[dict]]:
        raw = await self.store.getdel(f"{self.prefix}:oauth:{state}")
        if not raw:
            raise LinkDenied("Invalid or expired GitHub authorization.")
        grant = GitHubGrant.model_validate_json(raw)
        response = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": config.GITHUB_CLIENT_ID,
                "client_secret": config.GITHUB_CLIENT_SECRET,
                "redirect_uri": self.callback,
                "code_verifier": grant.verifier,
                "code": code,
            },
        )
        response.raise_for_status()
        token = response.json().get("access_token")
        if not token:
            raise LinkDenied("GitHub authorization failed.")
        headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
        installation_id = grant.installation_id
        async for installation in self._items(client, headers, "/user/installations", "installations"):
            if (installation["id"] == installation_id
                and str(installation["app_id"]) == config.GITHUB_APP_ID
                and not installation.get("suspended_at")):
                break
        else:
            raise LinkDenied("This GitHub account cannot access that installation.")

        # Use the user token, never the broader installation token, during linking.
        path = f"/user/installations/{installation_id}/repositories"
        repos = [repo async for repo in self._items(client, headers, path, "repositories")]
        if not repos:
            raise LinkDenied("No accessible repositories were selected.")
        return installation_id, repos

    @staticmethod
    async def _items(client: httpx.AsyncClient, headers: dict[str, str], path: str, field: str):
        page = 1
        while True:
            response = await client.get(
                f"https://api.github.com{path}",
                headers=headers,
                params={"page": page, "per_page": PAGE_SIZE},
            )
            if response.status_code in {401, 403, 404}:
                raise LinkDenied("GitHub did not authorize access to this installation.")
            response.raise_for_status()
            for item in response.json()[field]:
                yield item
            if "next" not in response.links:
                return
            page += 1
