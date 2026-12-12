"""Generate semantic-search embeddings for catalogue products.

The AI assistant and semantic search only return products that exist in the
`products` table AND have an embedding. Run this after importing products or
after upgrading to DressSync:

    python -m scripts.reindex_embeddings            # only products missing an embedding
    python -m scripts.reindex_embeddings --all      # rebuild every active product
"""
import argparse
import logging

from app.ai.runtime import get_embedding_service
from app.ai.services.product_embedding_service import index_catalog_product
from app.db.session import SessionLocal
from app.models.product import Product
from app.models.product_embedding import ProductEmbedding

logging.basicConfig(level=logging.INFO, format="%(message)s")
log = logging.getLogger("reindex")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="re-embed every active product")
    parser.add_argument("--batch", type=int, default=50)
    args = parser.parse_args()

    service = get_embedding_service()
    done = 0
    with SessionLocal() as db:
        query = db.query(Product).filter(Product.is_active.is_(True))
        if not args.all:
            have = db.query(ProductEmbedding.product_id)
            query = query.filter(~Product.product_id.in_(have))
        ids = [pid for (pid,) in query.with_entities(Product.product_id).order_by(Product.id)]
        log.info("Products to index: %s", len(ids))

        for start in range(0, len(ids), args.batch):
            for product in db.query(Product).filter(Product.product_id.in_(ids[start:start + args.batch])):
                index_catalog_product(db, service, product)
                done += 1
            log.info("Indexed %s / %s", done, len(ids))
    log.info("Finished. Indexed: %s", done)


if __name__ == "__main__":
    main()
