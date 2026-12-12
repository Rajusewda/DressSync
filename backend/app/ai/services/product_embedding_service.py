
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.ai.embeddings.service import EmbeddingService
from app.ai.services.okf_service import product_to_okf
from app.ai.schemas.product import ProductIntelligence
from app.models.product import Product
from app.models.product_embedding import ProductEmbedding


class ProductEmbeddingService:
    def __init__(self, embedding_service: EmbeddingService):
        self.embedding_service = embedding_service

    def save_product(
        self,
        db: Session,
        product_id: str,
        product: ProductIntelligence,
    ) -> ProductEmbedding:
        if not product_id or not product_id.strip():
            raise ValueError("product_id must not be empty")

        product_id = product_id.strip()
        knowledge_text = product_to_okf(product).strip()
        embedding = self.embedding_service.embed(knowledge_text)

        if len(embedding) != 384:
            raise ValueError(
                f"Expected 384 dimensions, got {len(embedding)}"
            )

        statement = insert(ProductEmbedding).values(
            product_id=product_id,
            product_name=product.name,
            knowledge_text=knowledge_text,
            embedding=embedding,
        )

        statement = statement.on_conflict_do_update(
            constraint="uq_product_embeddings_product_id",
            set_={
                "product_name": statement.excluded.product_name,
                "knowledge_text": statement.excluded.knowledge_text,
                "embedding": statement.excluded.embedding,
            },
        ).returning(ProductEmbedding)

        try:
            record = db.execute(statement).scalar_one()
            db.commit()
            db.refresh(record)
            return record
        except Exception:
            db.rollback()
            raise


def intelligence_from_product(product: Product) -> ProductIntelligence:
    """Build embedding input from real catalogue fields only (no invention)."""
    return ProductIntelligence(
        name=product.name,
        category=product.category or "",
        subcategory=product.subcategory or None,
        brand=product.brand,
        description=(f"For {product.audience}. " if product.audience else "") + (product.description or ""),
        price=float(product.price),
        material=product.material,
        available_sizes=[str(v) for v in (product.available_sizes or [])],
        occasions=[str(v) for v in (product.occasions or [])],
        colors=[str(v) for v in (product.colors or [])],
    )


def index_catalog_product(db: Session, embedding_service: EmbeddingService, product: Product) -> ProductEmbedding:
    """(Re)generate the embedding for one catalogue product."""
    return ProductEmbeddingService(embedding_service).save_product(
        db, product.product_id, intelligence_from_product(product)
    )
