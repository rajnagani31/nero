# Render web service with Celery

Run one Uvicorn process and one Celery solo worker under Supervisor. Both inherit
the service's environment. The worker processes one task at a time. This saves
the cost of a separate worker but shares memory and uptime. [Free web services](https://render.com/docs/free)
sleep after 15 minutes without incoming traffic. Queued work cannot wake the
service. Monitor worker logs and job completion separately from API health.

## Docker

Deploy from the root containing Dockerfile and pyproject.toml. Set **Docker Command** to

```sh
supervisord -c /app/deploy/supervisord.conf
```

Keep Render's PORT and set the health check to /api/health. The existing
entrypoint runs Alembic once before Supervisor starts. Confirm the target Neon
branch, backup, pgvector and migration revision before deploying. Only set
SKIP_MIGRATIONS=true if a separate migration step manages this database.
Remove the Docker Command override to return to web-only mode on port 8000.

## Native Python alternative

For Render Python with Python 3.13 and uv, use this build command.

```sh
uv sync --frozen --no-dev && uv pip install --python .venv/bin/python supervisor==4.3.0
```

Use this start command from the same project root. If a separate step already
runs Alembic, omit the first command and its trailing &&.

```sh
.venv/bin/alembic upgrade head && CELERY_RUN_USER="$(id -un)" exec .venv/bin/supervisord -c "$PWD/deploy/supervisord.conf"
```

## Configuration

- Use the same Render region and workspace for Key Value and Web. Copy the
  internal Redis URL, preserving credentials. Set REDIS_URL and CELERY_BROKER_URL
  to database /0 and CELERY_RESULT_BACKEND to /1. Use noeviction.
- In [Render Secret Files](https://render.com/docs/configure-environment-variables)
  use the filename github-app.pem and paste the full new private PEM as contents.
  Set GITHUB_PRIVATE_KEY_PATH=/etc/secrets/github-app.pem. The Docker worker runs
  as nobody. Verify that user can read the mounted file without logging its contents.
- Set GITHUB_APP_SLUG to the last segment of the production App public page.
  Set GITHUB_APP_ID to the number from that same App. Generate independent
  JWT_SECRET and GITHUB_WEBHOOK_SECRET values. Copy only the webhook secret
  into the GitHub App webhook settings.
- Use https://api.nerotechnology.online/api/webhook/github for webhook delivery
  and https://nerotechnology.online/github/callback for the setup URL.
  Use the setup URL as the GitHub OAuth callback URL too. See the steps below.
- With the frontend API rewrite deployed, use
  https://nerotechnology.online/api/auth/google/callback for Google and
  GOOGLE_REDIRECT_URI. Set FRONTEND_BASE_URL=https://nerotechnology.online,
  AUTH_COOKIE_SECURE=true and AUTH_COOKIE_SAMESITE=lax. Omit AUTH_COOKIE_DOMAIN.

## Verification

From PowerShell at the repository root, run `./deploy/test-supervisor.ps1`.
It uses disposable, network-isolated containers, skips migrations and checks
the API, a dummy review through Redis and the worker UID.

On Render, confirm the API health response and Celery ready message. Use a
test repository for a signed webhook and check the final review appears.
If the worker cannot access the PEM, review secret mount permissions before
enabling real jobs. Do not add private keys to the image.

## One codebase, two GitHub Apps

Use separate GitHub Apps, Google web clients, database credentials, Redis
instances, PEM files, JWT secrets and webhook secrets. Local settings go in
the ignored root .env file. Production settings go in Render Environment.
Never expose server secrets through VITE_ variables.

| Field | Local Compose | Production |
| --- | --- | --- |
| FRONTEND_BASE_URL | http://localhost:3000 | https://nerotechnology.online |
| GitHub Setup URL | http://localhost:3000/github/callback | https://nerotechnology.online/github/callback |
| GitHub Callback URL | http://localhost:3000/github/callback | https://nerotechnology.online/github/callback |
| Webhook URL | Public HTTPS tunnel to port 8000 plus /api/webhook/github | https://api.nerotechnology.online/api/webhook/github |
| GOOGLE_REDIRECT_URI | http://localhost:3000/api/auth/google/callback | https://nerotechnology.online/api/auth/google/callback |
| GITHUB_PRIVATE_KEY_PATH | keys/github-app.pem | /etc/secrets/github-app.pem |
| AUTH_COOKIE_SECURE | false | true |

1. Copy GITHUB_APP_ID, GITHUB_APP_SLUG, **GITHUB_CLIENT_ID** and
   **GITHUB_CLIENT_SECRET** from the same GitHub App for each environment.
   Keep "Request user authorization (OAuth) during installation" off. The
   server starts a separate authorization step using PKCE. Enable Pull
   request events with Contents read, Metadata read and Pull requests write.
   Set GITHUB_WEBHOOK_SECRET on both the corresponding App and its server.
2. Start Connect from the dashboard. GitHub returns an installation ID and
   state to the setup page. The UI posts them to /api/github/authorize,
   redirects to GitHub and sends the returned code and fresh state to
   /api/github/callback by POST. Redis 6.2+ stores each state for ten minutes
   and consumes it once. The server verifies the GitHub App and installation
   with the user's grant and only syncs repositories available to that user.
   New repositories added by webhook need a verified reconnect. A repository
   can be linked to one NeroAI account under the current schema.
3. Deploy apps/frontend including vercel.json. Test the UI host /api/health
   for JSON and /github/callback for the React page. Use the same browser
   hostname throughout login. For Vite use port 5173 in all browser URLs
   instead of 3000. The development proxy targets the unified gateway on 8000.
4. On Render use the rotated Neon URL with its SSL options and the internal
   Key Value URLs ending in :6379/0, :6379/0 and :6379/1 respectively. Set
   JWT_SECRET to an independent random secret of at least 32 characters.
   Keep DEBUG and both AUTO_ flags false. Do not copy dummy placeholders.
   Rotate previously shared credentials and revoke the tracked PEM upstream.
5. Sign in, connect a test repository, check permissions with a second user,
   open a test PR and confirm delivery through Celery. Review any pre-existing
   links before rollout. Earlier versions could link repositories without a
   verified grant. Existing production data is not rewritten automatically.

[GitHub installation guidance](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url)
and [GitHub App OAuth flow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)
