from app.ai.errors import AIUnavailableError
from app.ai.gateway.base import LLMProvider
from app.core.config import settings


class GeminiProvider(LLMProvider):

    def __init__(self):
        if not settings.GEMINI_API_KEY:
            raise AIUnavailableError("The AI assistant is not configured (GEMINI_API_KEY is missing).")

        # Imported lazily so the API starts (and tests run) without the SDK.
        from google import genai

        timeout_ms = int(settings.EXTERNAL_TIMEOUT_SECONDS * 1000)
        try:
            from google.genai import types

            self.client = genai.Client(
                api_key=settings.GEMINI_API_KEY,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )
        except (ImportError, AttributeError, TypeError):
            # Older SDKs without HttpOptions.timeout: fall back to the default client.
            self.client = genai.Client(api_key=settings.GEMINI_API_KEY)
        self.model = settings.GEMINI_MODEL

    def generate(self, prompt: str) -> str:
        response = self.client.models.generate_content(
            model=self.model,
            contents=prompt,
        )
        return response.text

    def generate_structured(self, prompt: str, response_schema):
        response = self.client.models.generate_content(
            model=self.model,
            contents=prompt,
            config={
                "response_mime_type": "application/json",
                "response_schema": response_schema,
            },
        )
        return response.parsed
