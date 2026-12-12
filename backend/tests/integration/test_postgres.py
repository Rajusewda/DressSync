"""Tests that need a REAL PostgreSQL with pgvector. Skipped unless TEST_DATABASE_URL is set.

    createdb dresssync_test            # an EMPTY, disposable database
    CREATE EXTENSION vector;           # (the migration also does this if the role may)
    TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/dresssync_test pytest -m postgres

Safety: the database name must contain "test"; the migration run needs an EMPTY database.
The URL is passed to Alembic via the environment; your real DATABASE_URL / .env is never used.
"""
import hashlib
import os
import subprocess
import sys
from app.ai.embeddings.base import EmbeddingProvider

import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

URL = os.getenv("TEST_DATABASE_URL", "")
BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL not set (needs a disposable PostgreSQL+pgvector database)"),
]


def _guard():
    name = (make_url(URL).database or "").lower()
    if "test" not in name:
        pytest.skip(f"refusing to touch database '{name}': its name must contain 'test'")


def alembic(*args):
    env = {**os.environ, "DATABASE_URL": URL, "SECRET_KEY": "x" * 40}
    return subprocess.run([sys.executable, "-m", "alembic", *args], cwd=BACKEND, env=env, capture_output=True, text=True)


@pytest.fixture(scope="module")
def engine():
    _guard()
    eng = create_engine(URL)
    yield eng
    eng.dispose()


@pytest.fixture(scope="module")
def migrated(engine):
    tables = set(inspect(engine).get_table_names())
    if tables and "alembic_version" not in tables:
        pytest.skip("database is not empty and not managed by Alembic; use an empty test database")
    if not tables:
        result = alembic("upgrade", "head")
        assert result.returncode == 0, result.stderr[-2000:]
    return engine


def test_fresh_database_upgrades_to_head_without_errors(engine):
    """Regression for the destructive/failing 98e19da5f5ba migration."""
    if set(inspect(engine).get_table_names()):
        pytest.skip("needs an EMPTY database for the fresh-install test")
    up = alembic("upgrade", "head")
    assert up.returncode == 0, up.stderr[-2000:]
    names = set(inspect(engine).get_table_names())
    assert {"users", "products", "product_embeddings", "orders", "order_items", "payments", "customer_addresses",
            "cart_items", "wishlist_items", "refresh_sessions", "seller_profiles", "delivery_partners"} <= names
    assert "product_embeddings_backup_vc_test" not in names                  # never created, never needed


def test_downgrade_to_base_and_back_is_clean(engine):
    if "alembic_version" not in set(inspect(engine).get_table_names()):
        pytest.skip("run the fresh-install test first")
    down = alembic("downgrade", "base")
    assert down.returncode == 0, down.stderr[-2000:]
    assert alembic("upgrade", "head").returncode == 0


def test_head_is_current_and_single(migrated):
    out = alembic("heads")
    assert out.returncode == 0 and out.stdout.count("(head)") == 1
    assert alembic("current").stdout.split()[0] in out.stdout


def test_constraints_and_indexes_exist(migrated):
    insp = inspect(migrated)
    assert "uq_product_embeddings_product_id" in {c["name"] for c in insp.get_unique_constraints("product_embeddings")}
    assert "ix_product_embeddings_product_id" not in {i["name"] for i in insp.get_indexes("product_embeddings")}
    cols = {c["name"] for c in insp.get_columns("products")}
    assert {"seller_id", "stock_quantity", "updated_at", "audience"} <= cols
    fks = {fk["referred_table"] for fk in insp.get_foreign_keys("products")}
    assert "users" in fks
    with migrated.connect() as conn:
        version = conn.execute(text("SELECT extversion FROM pg_extension WHERE extname='vector'")).scalar()
        assert version, "pgvector extension missing"
        parts = tuple(int(p) for p in version.split(".")[:3])
        has_hnsw = conn.execute(text("SELECT 1 FROM pg_indexes WHERE indexname='ix_product_embeddings_embedding_hnsw'")).first()
        assert bool(has_hnsw) == (parts >= (0, 5, 0))


def test_models_match_the_migrated_schema(migrated):
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from app.db.base import Base
    import app.models  # noqa: F401  (registers every table)

    with migrated.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    structural = [d for d in diff if d[0] in {"add_table", "remove_table", "add_column", "remove_column"}]
    assert structural == [], structural


class _StubEmbeddings(EmbeddingProvider):
    """Deterministic 384-d vectors so no model download / network is needed."""

    def embed(self, text: str):
        seed = hashlib.sha256(text.encode()).digest()
        return [((seed[i % len(seed)] / 255.0) - 0.5) for i in range(384)]


def test_semantic_search_with_real_pgvector(migrated):
    from sqlalchemy.orm import sessionmaker
    from app.ai.embeddings.service import EmbeddingService
    from app.ai.services.product_embedding_service import ProductEmbeddingService, intelligence_from_product
    from app.ai.services.semantic_search_service import SemanticSearchService
    from app.models.product import Product
    from app.models.product_embedding import ProductEmbedding

    service = EmbeddingService(_StubEmbeddings())
    Session = sessionmaker(bind=migrated)
    with Session() as db:
        ids = ["ITEST-1", "ITEST-2", "ITEST-OFF"]
        db.query(ProductEmbedding).filter(ProductEmbedding.product_id.in_(ids)).delete(synchronize_session=False)
        db.query(Product).filter(Product.product_id.in_(ids)).delete(synchronize_session=False)
        rows = [
            Product(product_id="ITEST-1", sku="ITEST-1", name="Blue linen shirt", category="Shirts", subcategory="Shirts",
                    description="Breathable summer shirt", price=1000, colors=[], available_sizes=[], occasions=[], is_active=True),
            Product(product_id="ITEST-2", sku="ITEST-2", name="Red party dress", category="Dresses", subcategory="Dresses",
                    description="Evening dress", price=3000, colors=[], available_sizes=[], occasions=[], is_active=True),
            Product(product_id="ITEST-OFF", sku="ITEST-OFF", name="Blue linen shirt", category="Shirts", subcategory="Shirts",
                    description="Breathable summer shirt", price=1000, colors=[], available_sizes=[], occasions=[], is_active=False),
        ]
        db.add_all(rows)
        db.commit()
        indexer = ProductEmbeddingService(service)
        for row in rows:
            indexer.save_product(db, row.product_id, intelligence_from_product(row))
            indexer.save_product(db, row.product_id, intelligence_from_product(row))        # upsert, not duplicate
        assert db.query(ProductEmbedding).filter(ProductEmbedding.product_id.in_(ids)).count() == 3

        try:
            search = SemanticSearchService(service)
            query_text = (
                db.query(ProductEmbedding)
                .filter_by(product_id="ITEST-1")
                .one()
                .knowledge_text
            )

            hits = search.search_catalog(db, query_text, limit=5)
            found = [p.product_id for p, _k, _d in hits]

            assert found[0] == "ITEST-1" and hits[0][2] < 0.01
            assert "ITEST-OFF" not in found
            assert [d for _p, _k, d in hits] == sorted(
                d for _p, _k, d in hits
            )

            assert (
                search.search_catalog(
                    db, query_text, limit=5, max_distance=0.0001
                )[0][0].product_id
                == "ITEST-1"
            )

            with pytest.raises(ValueError):
                search.search_catalog(db, "  ", limit=5)

            with pytest.raises(ValueError):
                search.search_catalog(db, "x", limit=0)

        finally:
            db.query(ProductEmbedding).filter(
                ProductEmbedding.product_id.in_(ids)
            ).delete(synchronize_session=False)

            db.query(Product).filter(
                Product.product_id.in_(ids)
            ).delete(synchronize_session=False)

            db.commit()