import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ai.errors import AIUnavailableError
from app.ai.runtime import get_rag_service, get_search_service
from app.core.config import settings
from app.core.rate_limit import RateLimiter
from app.db.session import get_db
from app.exceptions.exceptions import ServiceUnavailableException, TooManyRequestsException
from app.models.product import Product
from app.schemas.common import APIResponse
from app.schemas.product_search import (
    ProductAskRequest,
    ProductIdsRequest,
    ProductSearchItem,
    ProductSearchRequest,
    ProductSearchResponse,
)
from app.services.catalog import (
    SORTS,
    active_products_by_ids,
    apply_catalog_filters,
    apply_sort,
    product_to_dict,
)

router = APIRouter()
logger = logging.getLogger(__name__)

# AI endpoints are the expensive ones (embedding + LLM): tighter limit.
_ai_limiter = RateLimiter(limit=20, window_seconds=60)


def _ai_throttle(request: Request) -> None:
    from app.api.auth import client_ip

    retry_after = _ai_limiter.check(client_ip(request))
    if retry_after:
        raise TooManyRequestsException(retry_after)


@router.post("/search")
def search_products(
    request: ProductSearchRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _ai_throttle(http_request)
    try:
        results = get_search_service().search_catalog(
            db=db,
            query=request.query,
            limit=request.limit,
            max_distance=settings.SEMANTIC_MAX_DISTANCE,
        )

        response = ProductSearchResponse(
            query=request.query.strip(),
            total=len(results),
            products=[
                ProductSearchItem(
                    product_id=product.product_id,
                    product_name=product.name,
                    cosine_distance=distance,
                    price=float(product.price),
                    image_url=product.image_url,
                    category=product.category,
                    brand=product.brand,
                    in_stock=product.in_stock,
                )
                for product, _knowledge, distance in results
            ],
        )

        return APIResponse(data=response.model_dump())

    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    except Exception as exc:
        logger.exception("Semantic search failed")
        raise HTTPException(
            status_code=503,
            detail="Semantic search is temporarily unavailable.",
        ) from exc


@router.post("/ask")
def ask_shopping_assistant(
    request: ProductAskRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _ai_throttle(http_request)
    try:
        result = get_rag_service().ask(
            db=db,
            question=request.query,
            limit=request.limit,
            language=request.language,
        )
        return APIResponse(data=result)

    except AIUnavailableError as exc:
        raise ServiceUnavailableException("AI_UNAVAILABLE", str(exc)) from exc

    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    except Exception as exc:
        logger.exception("DressSync RAG request failed")
        raise HTTPException(
            status_code=502,
            detail="Shopping assistant is temporarily unavailable.",
        ) from exc


@router.get("/")
def get_products(
    category: str | None = None,
    audience: Literal["women", "men", "kids", "unisex"] | None = None,
    brand: str | None = None,
    search: str | None = Query(default=None, max_length=200),
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
    in_stock: bool = False,
    sort: str = "featured",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(status_code=422, detail="min_price cannot exceed max_price")

    if sort not in SORTS:
        raise HTTPException(status_code=422, detail=f"sort must be one of: {', '.join(SORTS)}")

    query = apply_catalog_filters(
        db.query(Product).filter(Product.is_active.is_(True)),
        category=category,
        audience=audience,
        brand=brand,
        search=search,
        min_price=min_price,
        max_price=max_price,
        in_stock=in_stock,
    )

    total = query.count()
    products = (
        apply_sort(query, sort)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return APIResponse(
        data={
            "items": [product_to_dict(product) for product in products],
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": (total + page_size - 1) // page_size,
        }
    )


@router.get("/facets")
def get_facets(
    audience: Literal["women", "men", "kids", "unisex"] | None = None,
    db: Session = Depends(get_db),
):
    """Filter options for the storefront: real categories, brands and price range."""
    base = apply_catalog_filters(
        db.query(Product).filter(Product.is_active.is_(True)), audience=audience
    )
    sub = base.with_entities(Product.id).subquery()

    categories = (
        db.query(Product.category, func.count(Product.id))
        .filter(Product.id.in_(db.query(sub.c.id)))
        .group_by(Product.category)
        .order_by(func.count(Product.id).desc(), Product.category.asc())
        .limit(60)
        .all()
    )
    brands = (
        db.query(Product.brand, func.count(Product.id))
        .filter(Product.id.in_(db.query(sub.c.id)), Product.brand.isnot(None))
        .group_by(Product.brand)
        .order_by(func.count(Product.id).desc(), Product.brand.asc())
        .limit(60)
        .all()
    )
    low, high = (
        db.query(func.min(Product.price), func.max(Product.price))
        .filter(Product.id.in_(db.query(sub.c.id)))
        .one()
    )

    return APIResponse(
        data={
            "categories": [{"name": name, "count": count} for name, count in categories if name],
            "brands": [{"name": name, "count": count} for name, count in brands if name],
            "price_range": {
                "min": float(low) if low is not None else 0,
                "max": float(high) if high is not None else 0,
            },
        }
    )


@router.post("/by-ids")
def get_products_by_ids(request: ProductIdsRequest, db: Session = Depends(get_db)):
    """Fresh data (price, stock, availability) for guest carts / wishlists."""
    ids = list(dict.fromkeys(i.strip() for i in request.ids if i.strip()))
    found = active_products_by_ids(db, ids)
    return APIResponse(
        data={
            "items": [product_to_dict(found[i]) for i in ids if i in found],
            "missing": [i for i in ids if i not in found],
        }
    )


@router.get("/{product_id}")
def get_product(
    product_id: str,
    db: Session = Depends(get_db),
):
    product = (
        db.query(Product)
        .filter(
            Product.product_id == product_id,
            Product.is_active.is_(True),
        )
        .first()
    )

    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    return APIResponse(data=product_to_dict(product))
