import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.backend.bot.application import config
from apps.backend.agents.pr_reviewer_agent.apps.llm_provider.graph.state import StructuredReviewOutput
from apps.backend.agents.pr_reviewer_agent.apps.llm_provider.service.ai_review_service import AIReviewService

ADAPTERS = "apps.backend.agents.pr_reviewer_agent.apps.llm_provider.adapters"
CHAT = "apps.backend.bot.workflow.openai_flow.openai_adapter"


@pytest.fixture(autouse=True)
def pairs(monkeypatch):
    for provider in ("GROQ", "OPENAI"):
        for role in (("PRIMARY", "FALLBACK") if provider == "GROQ" else ("PRIMARY",)):
            monkeypatch.setattr(config, f"{provider}_API_KEY_{role}", f"key-{provider}-{role}")
            monkeypatch.setattr(config, f"{provider}_MODEL_{role}", f"model-{provider}-{role}")


@pytest.mark.parametrize("tier,provider", [("free", "GROQ"), ("paid", "OPENAI")])
@pytest.mark.parametrize("summary", [False, True])
def test_reviews_switch_key_and_model_together(tier, provider, summary):
    groq = provider == "GROQ"
    target = "groq_adapter.ChatGroq" if groq else "openai_adapter.ChatOpenAI"
    first, second = MagicMock(), MagicMock()
    for client, outcome in [
        (first, RuntimeError("429")),
        (second, StructuredReviewOutput(findings=[], summary="reviewed")),
    ]:
        client.with_structured_output.return_value = client
        client.ainvoke = AsyncMock(side_effect=[outcome])

    with patch(f"{ADAPTERS}.{target}", side_effect=[first, second]) as constructor, patch(
        f"{ADAPTERS}.groq_adapter.ChatGroq" if not groq else f"{ADAPTERS}.openai_adapter.ChatOpenAI"
    ) as other_provider:
        service = AIReviewService(force_dummy=False)
        if summary:
            result = asyncio.run(service.generate_aggregate_summary(
                pr_title="demo", pr_description="", total_files=1, file_summaries="ok",
                critical_findings_count=0, high_findings_count=0, user_tier=tier,
            ))
            assert ("reviewed" if groq else "synthesis unavailable") in result
        else:
            result = asyncio.run(service.review_file(
                filename="test.py", status="modified", patch="+print(1)", user_tier=tier,
            ))
            assert result.metadata.fallback_used is groq
            if groq:
                assert result.metadata.model == "model-GROQ-FALLBACK"
            else:
                assert result.metadata.status == "failed"
        other_provider.assert_not_called()
        assert constructor.call_count == (2 if groq else 1)
        for call, role in zip(constructor.call_args_list, ("PRIMARY", "FALLBACK")):
            assert call.kwargs["groq_api_key" if groq else "api_key"] == f"key-{provider}-{role}"
            assert call.kwargs["model_name" if groq else "model"] == f"model-{provider}-{role}"


def test_chat_clients_pair_keys_and_models(monkeypatch):
    from apps.backend.bot.workflow.openai_flow.openai_adapter.groq_llm_service import GroqLLMService
    from apps.backend.bot.workflow.openai_flow.openai_adapter.openai_llm_service import OpenAILLMService

    monkeypatch.setattr(config, "GROQ_CHAT_MODEL", "model-GROQ-PRIMARY")
    monkeypatch.setattr(config, "GROQ_CHAT_FALLBACK_MODEL", "model-GROQ-FALLBACK")
    for provider, service, target, key in (
        ("GROQ", GroqLLMService, "groq_llm_service.ChatGroq", "groq_api_key"),
        ("OPENAI", OpenAILLMService, "openai_llm_service.ChatOpenAI", "api_key"),
    ):
        first, second = MagicMock(), MagicMock()
        with patch(f"{CHAT}.{target}", side_effect=[first, second]) as constructor:
            service().bind_tools([])
            if provider == "GROQ":
                first.with_fallbacks.assert_called_once_with([second])
            else:
                constructor.assert_called_once()
                first.with_fallbacks.assert_not_called()
            for call, role in zip(constructor.call_args_list, ("PRIMARY", "FALLBACK")):
                assert call.kwargs[key] == f"key-{provider}-{role}"
                assert call.kwargs["model"] == f"model-{provider}-{role}"
