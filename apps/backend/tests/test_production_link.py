import hashlib
import hmac
from types import SimpleNamespace
from unittest.mock import Mock
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.routers import github
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.service.github_link import STATE_TTL
from apps.backend.bot.application import config
from apps.backend.bot.application.dependencies.auth import get_auth_service, get_current_user_from_db
from apps.backend.bot.application.main import app


class Store(dict):
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        pass

    async def set(self, key, value, ex):
        assert ex == STATE_TTL
        self[key] = value

    async def getdel(self, key):
        return self.pop(key, None)


@pytest.fixture
def flow(monkeypatch):
    store = Store()
    user = SimpleNamespace(id=8, session_id=99, user_type="registered")
    repo = Mock()
    repo.sync_user_installation_repositories.return_value = [1]
    monkeypatch.setattr(github.Redis, "from_url", lambda *a, **kw: store)
    monkeypatch.setattr(config, "GITHUB_CLIENT_ID", "test-client")
    monkeypatch.setattr(config, "GITHUB_CLIENT_SECRET", "test-client-secret")
    monkeypatch.setattr(config, "GITHUB_APP_SLUG", "sample-app")
    monkeypatch.setattr(config, "GITHUB_APP_ID", "100")
    app.dependency_overrides[get_current_user_from_db] = lambda: user
    app.dependency_overrides[github.github_service] = lambda: repo
    try:
        with TestClient(app, base_url="https://testserver") as client:
            yield client, user, store, repo
    finally:
        app.dependency_overrides.clear()


def query(response):
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return parse_qs(urlsplit(response.json()["url"]).query)


def authorize(client):
    state = query(client.get("/api/github/install"))["state"][0]
    return query(client.post("/api/github/authorize", json={"state": state, "installation_id": "17"}))


@pytest.mark.parametrize("slug,origin,app_id", [
    ("dev-app", "http://localhost:3000", "101"),
    ("prod-app", "https://ui.example.org", "102"),
])
def test_scoped_connection(flow, monkeypatch, slug, origin, app_id):
    client, user, store, repo = flow
    monkeypatch.setattr(config, "GITHUB_APP_SLUG", slug)
    monkeypatch.setattr(config, "GITHUB_APP_ID", app_id)
    monkeypatch.setattr(config, "FRONTEND_BASE_URL", origin)
    start = client.get("/api/github/install")
    assert urlsplit(start.json()["url"]).path == f"/apps/{slug}/installations/new"
    state = query(start)["state"][0]
    params = {"installation_id": 17, "state": state}
    user.session_id += 1
    assert client.post("/api/github/authorize", json=params).status_code == 403
    user.session_id -= 1
    auth = query(client.post("/api/github/authorize", json=params))
    assert auth["redirect_uri"] == [origin + "/github/callback"]
    assert auth["code_challenge_method"] == ["S256"]
    assert client.post("/api/github/authorize", json=params).status_code == 403

    def provider(request):
        if request.url.path == "/login/oauth/access_token":
            body = parse_qs(request.content.decode())
            assert body["redirect_uri"] == auth["redirect_uri"]
            assert body["code_verifier"] and body["code"] == ["approved"]
            return httpx.Response(200, json={"access_token": "user-grant"})
        assert request.headers["Authorization"] == "Bearer user-grant"
        if request.url.path == "/user/installations":
            return httpx.Response(200, json={"installations": [{"id": 17, "app_id": int(app_id)}]})
        assert request.url.path == "/user/installations/17/repositories"
        return httpx.Response(200, json={"repositories": [{"id": 41}]})

    factory = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: factory(transport=httpx.MockTransport(provider)))
    body = {"state": auth["state"][0], "code": "approved"}
    assert client.post("/api/github/callback", json=body).status_code == 200
    assert client.post("/api/github/callback", json=body).status_code == 403
    repo.sync_user_installation_repositories.assert_called_once_with([{"id": 41}], installation_id=17, user_id=8)
    assert not store


@pytest.mark.parametrize("installation", [
    {"id": 17, "app_id": 200},
    {"id": 18, "app_id": 100},
    {"id": 17, "app_id": 100, "suspended_at": "2026-01-01"},
])
def test_wrong_or_suspended_installation_never_links(flow, monkeypatch, installation):
    client, _, _, repo = flow
    state = authorize(client)["state"][0]
    def provider(request):
        if request.method == "POST":
            return httpx.Response(200, json={"access_token": "user-grant"})
        assert request.url.path == "/user/installations"
        return httpx.Response(200, json={"installations": [installation]})
    factory = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: factory(transport=httpx.MockTransport(provider)))
    assert client.post("/api/github/callback", json={"state": state, "code": "test"}).status_code == 403
    repo.sync_user_installation_repositories.assert_not_called()


def test_guest_expired_state_and_missing_configuration(flow, monkeypatch):
    client, user, store, repo = flow
    state = authorize(client)["state"][0]
    store.clear()
    assert client.post("/api/github/callback", json={"state": state, "code": "x"}).status_code == 403
    assert client.get("/api/github/callback?installation_id=17").status_code == 405
    user.user_type = "guest"
    assert client.get("/api/github/install").status_code == 403
    user.user_type = "registered"
    monkeypatch.setattr(config, "GITHUB_CLIENT_SECRET", None)
    assert client.get("/api/github/install").status_code == 503
    repo.sync_user_installation_repositories.assert_not_called()


def test_webhook_signature_and_no_payload_file(flow, monkeypatch, tmp_path):
    client, *_ = flow
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(config, "GITHUB_WEBHOOK_SECRET", "test-hook")
    payload = b'{"installation":{"id":17}}'
    url = "/api/webhook/github"
    headers = {"X-GitHub-Event": "installation"}
    service = Mock()
    service.process_installation_webhook.return_value = []
    app.dependency_overrides[github.get_code_review_service] = lambda: service
    assert client.post(url, content=payload, headers=headers).status_code == 401
    headers["X-Hub-Signature-256"] = "sha256=" + hmac.new(b"test-hook", payload, hashlib.sha256).hexdigest()
    assert client.post(url, content=payload, headers=headers).status_code == 200
    service.process_installation_webhook.assert_called_once()
    assert not (tmp_path / "payload.json").exists()


def test_google_browser_state(flow):
    client, *_ = flow
    auth = Mock()
    auth.google_login_url.return_value = True, "https://accounts.google.com/?state=sample", None
    auth.build_frontend_redirect_url.return_value = "https://testserver"
    app.dependency_overrides[get_auth_service] = lambda: auth
    assert client.get("/api/auth/google/url").headers["cache-control"] == "no-store"
    url = "/api/auth/google/callback?code=example&state="
    assert client.get(url + "other").status_code == 403
    auth.login_with_google_callback.assert_not_called()
    assert client.get(url + "sample", follow_redirects=False).status_code == 302
    assert client.get(url + "sample").status_code == 403
    auth.login_with_google_callback.assert_called_once()


def test_cors_allows_configured_origin_only(flow):
    client, *_ = flow
    for origin in (config.FRONTEND_BASE_URL, "https://unknown.ngrok-free.app"):
        result = client.options("/api/health", headers={"Origin": origin, "Access-Control-Request-Method": "GET"})
        assert (result.headers.get("access-control-allow-origin") == origin) == (origin == config.FRONTEND_BASE_URL)
