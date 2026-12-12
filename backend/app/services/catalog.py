"""Shared catalogue helpers (serialisation, filtering) used by the public,
seller, cart and AI layers so every endpoint describes a product identically."""
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.product import Product

SORTS = ("featured", "newest", "price_asc", "price_desc", "name")


def escape_like(term: str) -> str:
    """Escape LIKE wildcards so user input is matched literally."""
    return term.replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_")


def product_to_dict(product: Product) -> dict:
    return {
        "product_id": product.product_id,
        "sku": product.sku,
        "name": product.name,
        "category": product.category,
        "subcategory": product.subcategory,
        "description": product.description,
        "brand": product.brand,
        "price": float(product.price),
        "image_url": product.image_url,
        "colors": product.colors or [],
        "available_sizes": product.available_sizes or [],
        "material": product.material,
        "occasions": product.occasions or [],
        "audience": product.audience,
        "stock_quantity": product.stock_quantity,
        "in_stock": product.in_stock,
    }


def apply_catalog_filters(
    query,
    *,
    category: str | None = None,
    audience: str | None = None,
    brand: str | None = None,
    search: str | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    in_stock: bool = False,
):
    if category:
        query = query.filter(Product.category.ilike(escape_like(category.strip()), escape="\\"))

    if audience:
        wanted = audience.strip().lower()
        # "unisex" items are shown in both the men's and women's collections.
        if wanted in {"men", "women"}:
            query = query.filter(Product.audience.in_([wanted, "unisex"]))
        else:
            query = query.filter(Product.audience == wanted)

    if brand:
        query = query.filter(Product.brand.ilike(escape_like(brand.strip()), escape="\\"))

    if search and search.strip():
        # Every word must match somewhere ("blue shirt" => blue AND shirt).
        for token in search.split()[:6]:
            like = f"%{escape_like(token)}%"
            query = query.filter(
                or_(
                    Product.name.ilike(like, escape="\\"),
                    Product.description.ilike(like, escape="\\"),
                    Product.brand.ilike(like, escape="\\"),
                    Product.category.ilike(like, escape="\\"),
                    Product.subcategory.ilike(like, escape="\\"),
                )
            )

    if min_price is not None:
        query = query.filter(Product.price >= min_price)
    if max_price is not None:
        query = query.filter(Product.price <= max_price)

    if in_stock:
        query = query.filter(or_(Product.stock_quantity.is_(None), Product.stock_quantity > 0))

    return query


def apply_sort(query, sort: str):
    if sort == "price_asc":
        return query.order_by(Product.price.asc(), Product.id.asc())
    if sort == "price_desc":
        return query.order_by(Product.price.desc(), Product.id.asc())
    if sort == "name":
        return query.order_by(Product.name.asc(), Product.id.asc())
    if sort == "newest":
        return query.order_by(Product.id.desc())
    return query.order_by(Product.id.asc())


def active_products_by_ids(db: Session, product_ids: list[str]) -> dict[str, Product]:
    if not product_ids:
        return {}
    rows = (
        db.query(Product)
        .filter(Product.product_id.in_(product_ids), Product.is_active.is_(True))
        .all()
    )
    return {row.product_id: row for row in rows}
