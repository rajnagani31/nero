from enum import Enum

from apps.backend.bot.application import config
from langchain_openai import ChatOpenAI



class LLMModels(Enum):
    GPT_4O_MINI = "gpt-4o-mini"
    GPT_4O = "gpt-4o"
    GPT_5 = "gpt-5"
    GPT_5_MINI = "gpt-5.4-mini"
    GPT_5_NENO = "gpt-5.4-nano"


class OpenAILLMService:
    def __init__(self, model_name: str | None = None):
        self.api_key = config.OPENAI_API_KEY_PRIMARY
        self.model_name = model_name or config.OPENAI_MODEL_PRIMARY
        if not self.api_key:
            raise ValueError("OPENAI_API_KEY_PRIMARY is not configured")
        self._chat_model = None

    def bind_tools(self, tools: list):
        client = ChatOpenAI(api_key=self.api_key, model=self.model_name, streaming=True)
        self._chat_model = client.bind_tools(tools) if tools else client
        return self
