"""Products: seller ownership, stock, updated_at, audience; HNSW vector index.

Revision ID: d3e5f7a9b1c2
Revises: c2d4e6f8a0b1

Safety notes
------------
* Purely additive. No existing column, row, product_id or sku is modified.
* New columns are nullable (seller_id, stock_quantity, audience) or carry a
  server default (updated_at), so the ALTERs are metadata-only on PostgreSQL 11+
  and never rewrite existing rows destructively.
* seller_id -> users.id uses ON DELETE SET NULL: deleting a seller account can
  never delete catalogue products or break order history.
* `audience` is back-filled from product text with the same keyword rules as
  app/services/audience.py. Rows that match nothing stay NULL.
* The HNSW index needs pgvector >= 0.5.0. The migration checks the installed
  extension version and skips the index (with a notice) on older versions
  instead of failing; semantic search still works, just with a sequential scan.
"""
import re

import sqlalchemy as sa
from alembic import op

revision = "d3e5f7a9b1c2"
down_revision = "c2d4e6f8a0b1"
branch_labels = None
depends_on = None

HNSW_INDEX = "ix_product_embeddings_embedding_hnsw"

# Keep in sync with app/services/audience.py (PostgreSQL \y == word boundary).
KIDS = r"\y(kid|kids|boy|boys|girl|girls|baby|babies|toddler|infant|children|child|junior|juniors)\y"
WOMEN = r"\y(women|woman|womens|womenswear|ladies|lady|ladieswear|female)\y"
MEN = r"\y(men|mens|man|menswear|male|gents)\y"
UNISEX = r"\y(unisex)\y"


def _vector_version(bind) -> tuple[int, ...] | None:
    row = bind.execute(
        sa.text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
    ).first()
    if not row:
        return None
    return tuple(int(p) for p in re.findall(r"\d+", row[0])[:3])


def upgrade() -> None:
    bind = op.get_bind()

    op.add_column("products", sa.Column("seller_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_products_seller_id_users", "products", "users",
        ["seller_id"], ["id"], ondelete="SET NULL",
    )
    op.create_index("ix_products_seller_id", "products", ["seller_id"])

    op.add_column("products", sa.Column("stock_quantity", sa.Integer(), nullable=True))
    op.create_check_constraint(
        "ck_products_stock_non_negative", "products",
        "stock_quantity IS NULL OR stock_quantity >= 0",
    )

    op.add_column(
        "products",
        sa.Column(
            "updated_at", sa.DateTime(timezone=True),
            server_default=sa.text("now()"), nullable=False,
        ),
    )

    op.add_column("products", sa.Column("audience", sa.String(length=20), nullable=True))
    op.create_index("ix_products_audience", "products", ["audience"])

    # Back-fill audience for existing rows (NULL when nothing matches).
    text_expr = "concat_ws(' ', name, category, subcategory, brand, description)"
    bind.execute(sa.text(f"""
        UPDATE products SET audience = CASE
            WHEN {text_expr} ~* :unisex THEN 'unisex'
            WHEN {text_expr} ~* :kids   THEN 'kids'
            WHEN {text_expr} ~* :women  THEN 'women'
            WHEN {text_expr} ~* :men    THEN 'men'
            ELSE NULL END
        WHERE audience IS NULL
    """), {"unisex": UNISEX, "kids": KIDS, "women": WOMEN, "men": MEN})

    version = _vector_version(bind)
    if version is None:
        print("NOTICE: pgvector extension not found; skipping HNSW index.")
    elif version < (0, 5, 0):
        print(f"NOTICE: pgvector {'.'.join(map(str, version))} < 0.5.0 has no HNSW; skipping index.")
    else:
        op.execute(
            f"CREATE INDEX IF NOT EXISTS {HNSW_INDEX} "
            "ON product_embeddings USING hnsw (embedding vector_cosine_ops)"
        )


def downgrade() -> None:
    op.execute(f"DROP INDEX IF EXISTS {HNSW_INDEX}")
    op.drop_index("ix_products_audience", table_name="products")
    op.drop_column("products", "audience")
    op.drop_column("products", "updated_at")
    op.drop_constraint("ck_products_stock_non_negative", "products", type_="check")
    op.drop_column("products", "stock_quantity")
    op.drop_index("ix_products_seller_id", table_name="products")
    op.drop_constraint("fk_products_seller_id_users", "products", type_="foreignkey")
    op.drop_column("products", "seller_id")
