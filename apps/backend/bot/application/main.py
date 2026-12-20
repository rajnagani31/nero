from fastapi import FastAPI
from .config import FRONTEND_BASE_URL, IS_LOCAL
from fastapi.middleware.cors import CORSMiddleware

from .router.auth.auth_api import router as auth_router
from .router.chat_history.chat_history_api import router as chat_history_router
from .router.bot_api.chat_api import router as chat_router
from .router.v2.chat_api import router as chat_v2_router
from apps.backend.agents.pr_reviewer_agent.apps.code_reviewer.routers.github import router as github_router
from apps.backend.agents.pr_reviewer_agent.apps.pull_requests.router import router as pull_requests_router
from apps.backend.agents.pr_reviewer_agent.apps.analytics.router import router as analytics_router

app = FastAPI(title="Codebot & NeroAI Unified Gateway")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_BASE_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
@app.get("/api/health")
async def health_check():
    """Public health check endpoint for monitoring and uptime probes."""
    return {"status": "ok", "service": "neroai-unified-gateway", "version": "0.1.0"}

app.include_router(auth_router, prefix="/api")
app.include_router(chat_history_router, prefix="/api")
app.include_router(chat_router, prefix="/api")
if IS_LOCAL:
    app.include_router(chat_v2_router, prefix="/api")
app.include_router(github_router, prefix="/api")
app.include_router(pull_requests_router, prefix="/api")
app.include_router(analytics_router, prefix="/api")
