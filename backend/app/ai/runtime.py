"""Lazily-created AI singletons.

The embedding model is large; creating it at import time slowed every cold
start and made the module impossible to import in tests. Everything here is
built on first use and then reused.
"""
from functools import lru_cache

from app.ai.embeddings.local import LocalEmbeddingProvider
from app.ai.embeddings.service import EmbeddingService
from app.ai.services.rag_service import RAGService
from app.ai.services.semantic_search_service import SemanticSearchService


@lru_cache(maxsize=1)
def get_embedding_service() -> EmbeddingService:
    return EmbeddingService(LocalEmbeddingProvider())


@lru_cache(maxsize=1)
def get_search_service() -> SemanticSearchService:
    return SemanticSearchService(get_embedding_service())


@lru_cache(maxsize=1)
def get_rag_service() -> RAGService:
    from app.ai.gateway.gemini import GeminiProvider
    from app.ai.services.llm_service import LLMService

    return RAGService(
        search_service=get_search_service(),
        llm_service=LLMService(GeminiProvider()),
    )
