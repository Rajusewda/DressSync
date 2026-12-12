from abc import ABC, abstractmethod


class LLMProvider(ABC):
    """Base contract for LLM providers."""

    @abstractmethod
    def generate(self, prompt: str) -> str:
        pass

    def generate_structured(self, prompt: str, response_schema):
        raise NotImplementedError("This provider does not support structured output")
