from langchain_groq import ChatGroq

from apps.backend.bot.application import config


class GroqLLMService:
    def __init__(self) -> None:
        self.api_key = config.GROQ_API_KEY_PRIMARY
        self.model_name = config.GROQ_CHAT_MODEL
        if not self.api_key:
            raise ValueError("GROQ_API_KEY_PRIMARY is not configured")
        self._chat_model = None

    def bind_tools(self, tools: list):
        def build(key: str, model: str):
            client = ChatGroq(groq_api_key=key, model=model, streaming=True)
            return client.bind_tools(tools) if tools else client

        self._chat_model = build(self.api_key, self.model_name)
        if config.GROQ_API_KEY_FALLBACK:
            fallback = build(config.GROQ_API_KEY_FALLBACK, config.GROQ_CHAT_FALLBACK_MODEL)
            self._chat_model = self._chat_model.with_fallbacks([fallback])
        return self
