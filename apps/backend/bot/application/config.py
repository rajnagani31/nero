import os
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from apps.backend.bot.application.model.pg_vectore import Base
from apps.backend.bot.application.model import chat_history  # noqa: F401
from apps.backend.bot.application.model import web_search  # noqa: F401

PROJECT_ROOT = Path(__file__).resolve().parents[4]
load_dotenv(PROJECT_ROOT / ".env", override=False)


DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://postgres:postgres@localhost/codebot",
)
JWT_SECRET = os.getenv("JWT_SECRET") or "codebot-dev-jwt-secret"
ACCESS_TOKEN_EXPIRES_SECONDS = int(
    os.getenv("ACCESS_TOKEN_EXPIRES_SECONDS", str(60 * 15))
)
REFRESH_TOKEN_EXPIRES_SECONDS = int(
    os.getenv("REFRESH_TOKEN_EXPIRES_SECONDS", str(60 * 60 * 24 * 30))
)
GUEST_SESSION_EXPIRES_SECONDS = int(
    os.getenv("GUEST_SESSION_EXPIRES_SECONDS", str(60 * 60 * 24 * 3))
)
GUEST_MESSAGE_LIMIT = int(os.getenv("GUEST_MESSAGE_LIMIT", "5"))
AUTH_COOKIE_SECURE = os.getenv("AUTH_COOKIE_SECURE", "false").lower() == "true"
AUTH_COOKIE_SAMESITE = os.getenv("AUTH_COOKIE_SAMESITE", "lax")
AUTH_COOKIE_DOMAIN = os.getenv("AUTH_COOKIE_DOMAIN") or None
FRONTEND_BASE_URL = os.getenv("FRONTEND_BASE_URL", "http://localhost:3000").rstrip("/")
_origin = urlsplit(FRONTEND_BASE_URL)
if not _origin.hostname or _origin.path or _origin.username or _origin.query or _origin.fragment:
    raise ValueError("FRONTEND_BASE_URL must be a single browser origin")
IS_LOCAL = _origin.hostname in {"localhost", "127.0.0.1", "::1"}
if _origin.scheme != "https" and not (IS_LOCAL and _origin.scheme == "http"):
    raise ValueError("Only loopback origins may use HTTP")
if os.getenv("RENDER") == "true" and IS_LOCAL:
    raise ValueError("Set FRONTEND_BASE_URL to your HTTPS frontend on Render")
if not IS_LOCAL:
    if not AUTH_COOKIE_SECURE or len(JWT_SECRET) < 32:
        raise ValueError("HTTPS deployments require secure cookies and a strong JWT_SECRET")
    if not os.getenv("DATABASE_URL") or not os.getenv("REDIS_URL"):
        raise ValueError("Configure DATABASE_URL and REDIS_URL for deployment")
GITHUB_CLIENT_ID = os.getenv("GITHUB_CLIENT_ID")
GITHUB_CLIENT_SECRET = os.getenv("GITHUB_CLIENT_SECRET")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET")
GOOGLE_REDIRECT_URI = os.getenv("GOOGLE_REDIRECT_URI") or f"{FRONTEND_BASE_URL}/api/auth/google/callback"
if not IS_LOCAL and GOOGLE_REDIRECT_URI != f"{FRONTEND_BASE_URL}/api/auth/google/callback":
    raise ValueError("Use the frontend /api/auth/google/callback URL for Google OAuth")
GITHUB_APP_ID = os.getenv("GITHUB_APP_ID")
_github_private_key_path = os.getenv("GITHUB_PRIVATE_KEY_PATH")
GITHUB_PRIVATE_KEY_PATH = (
    str((PROJECT_ROOT / _github_private_key_path).resolve())
    if _github_private_key_path and not Path(_github_private_key_path).is_absolute()
    else _github_private_key_path
)
GITHUB_WEBHOOK_SECRET = os.getenv("GITHUB_WEBHOOK_SECRET")
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", REDIS_URL)
CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/1")
# Accept the original single-key and single-model settings during rollout.
OPENAI_API_KEY_PRIMARY = os.getenv("OPENAI_API_KEY_PRIMARY") or os.getenv("OPENAI_API_KEY")
OPENAI_MODEL_PRIMARY = os.getenv("OPENAI_MODEL_PRIMARY") or os.getenv("OPENAI_MODEL") or "gpt-4o"
OPENAI_API_KEY = OPENAI_API_KEY_PRIMARY
OPENAI_MODEL = OPENAI_MODEL_PRIMARY

GROQ_API_KEY_PRIMARY = os.getenv("GROQ_API_KEY_PRIMARY") or os.getenv("GROQ_API_KEY")
GROQ_API_KEY_FALLBACK = os.getenv("GROQ_API_KEY_FALLBACK") or None
_groq_model = os.getenv("GROQ_MODEL_PRIMARY") or os.getenv("GROQ_MODEL")
GROQ_MODEL_PRIMARY = _groq_model or "openai/gpt-oss-120b"
GROQ_CHAT_MODEL = _groq_model or "openai/gpt-oss-20b"
GROQ_CHAT_FALLBACK_MODEL = os.getenv("GROQ_MODEL_FALLBACK") or GROQ_CHAT_MODEL
GROQ_MODEL_FALLBACK = os.getenv("GROQ_MODEL_FALLBACK") or GROQ_MODEL_PRIMARY
GROQ_MODEL = GROQ_MODEL_PRIMARY
AUTO_CREATE_SCHEMA = os.getenv("AUTO_CREATE_SCHEMA", "false").lower() == "true"
AUTO_MIGRATE_LEGACY_AUTH_SCHEMA = (
    os.getenv("AUTO_MIGRATE_LEGACY_AUTH_SCHEMA", "true").lower() == "true"
)
GITHUB_APP_SLUG = os.getenv("GITHUB_APP_SLUG")

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(
    bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
)
