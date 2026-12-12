from app.ai.embeddings.base import EmbeddingProvider

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"


class LocalEmbeddingProvider(EmbeddingProvider):
    """Loads the sentence-transformers model on first use, not at import."""

    def __init__(self):
        self._model = None

    @property
    def model(self):
        if self._model is None:
            from sentence_transformers import SentenceTransformer

            self._model = SentenceTransformer(MODEL_NAME)
        return self._model

    def embed(self, text: str) -> list[float]:
        return self.model.encode(text).tolist()
