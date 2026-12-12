
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.embeddings.service import EmbeddingService
from app.models.product import Product
from app.models.product_embedding import ProductEmbedding


class SemanticSearchService:
    def __init__(self, embedding_service: EmbeddingService):
        self.embedding_service = embedding_service

    def search(
        self,
        db: Session,
        query: str,
        limit: int = 10,
    ) -> list[tuple[ProductEmbedding, float]]:
        query = query.strip()

        if not query:
            raise ValueError("Search query must not be empty")

        if not 1 <= limit <= 50:
            raise ValueError("limit must be between 1 and 50")

        query_embedding = self.embedding_service.embed(query)

        if len(query_embedding) != 384:
            raise ValueError(
                f"Expected 384 dimensions, got {len(query_embedding)}"
            )

        distance = ProductEmbedding.embedding.cosine_distance(
            query_embedding
        )

        statement = (
            select(ProductEmbedding, distance.label("cosine_distance"))
            .order_by(distance.asc())
            .limit(limit)
        )

        results = db.execute(statement).all()

        return [
            (product, float(cosine_distance))
            for product, cosine_distance in results
        ]


    def search_catalog(
        self,
        db: Session,
        query: str,
        limit: int = 10,
        max_distance: float | None = None,
    ) -> list[tuple[Product, str, float]]:
        """Semantic search restricted to products that are actually for sale.

        Returns (product, knowledge_text, cosine_distance), nearest first. The
        nearest-neighbour step runs on the embeddings table alone (so the HNSW
        index can be used) over-fetching candidates, then joins the live,
        active catalogue rows.
        """
        query = query.strip()

        if not query:
            raise ValueError("Search query must not be empty")

        if not 1 <= limit <= 50:
            raise ValueError("limit must be between 1 and 50")

        query_embedding = self.embedding_service.embed(query)

        if len(query_embedding) != 384:
            raise ValueError(f"Expected 384 dimensions, got {len(query_embedding)}")

        distance = ProductEmbedding.embedding.cosine_distance(query_embedding)

        candidates = (
            select(
                ProductEmbedding.product_id.label("product_id"),
                ProductEmbedding.knowledge_text.label("knowledge_text"),
                distance.label("distance"),
            )
            .order_by(distance.asc())
            .limit(limit * 5)
            .subquery()
        )

        statement = (
            select(Product, candidates.c.knowledge_text, candidates.c.distance)
            .join(candidates, candidates.c.product_id == Product.product_id)
            .where(Product.is_active.is_(True))
            .order_by(candidates.c.distance.asc())
            .limit(limit)
        )

        if max_distance is not None:
            statement = statement.where(candidates.c.distance <= max_distance)

        results = db.execute(statement).all()
        return [
            (product, knowledge_text or "", float(dist))
            for product, knowledge_text, dist in results
        ]
