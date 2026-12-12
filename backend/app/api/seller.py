import logging
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.dependencies import SellerContext, get_current_seller
from app.db.session import SessionLocal, get_db
from app.models.order import Order, OrderItem
from app.models.product import Product
from app.schemas.common import APIResponse
from app.schemas.seller import ProductWrite
from app.services.audience import infer_audience
from app.services.catalog import apply_sort, escape_like, product_to_dict

router = APIRouter()
logger = logging.getLogger(__name__)

LOW_STOCK_THRESHOLD = 5
PAID_STATUSES = ("confirmed", "shipped", "out_for_delivery", "delivered")


def _own_products(db: Session, ctx: SellerContext):
    return db.query(Product).filter(Product.seller_id == ctx.user.id)


def _get_owned(db: Session, ctx: SellerContext, product_id: str) -> Product:
    product = _own_products(db, ctx).filter(Product.product_id == product_id).first()
    # 404 (not 403) so other sellers' product ids cannot be probed.
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


def _reindex(product_id: str) -> None:
    """Best-effort embedding refresh after the response has been sent."""
    try:
        from app.ai.runtime import get_embedding_service
        from app.ai.services.product_embedding_service import index_catalog_product

        with SessionLocal() as db:
            product = db.query(Product).filter(Product.product_id == product_id).first()
            if product and product.is_active:
                index_catalog_product(db, get_embedding_service(), product)
    except Exception:
        logger.exception("Embedding refresh failed for %s (run scripts/reindex_embeddings.py)", product_id)


def _apply(product: Product, data: ProductWrite) -> None:
    product.name = data.name
    product.description = data.description
    product.category = data.category
    product.subcategory = data.subcategory or data.category
    product.brand = data.brand
    product.price = data.price
    product.image_url = data.image_url
    product.colors = data.colors
    product.available_sizes = data.available_sizes
    product.material = data.material
    product.occasions = data.occasions
    product.audience = data.audience or infer_audience(
        data.name, data.category, data.subcategory, data.description
    )
    product.stock_quantity = data.stock_quantity
    product.is_active = data.is_active


@router.get("/me")
def seller_me(ctx: SellerContext = Depends(get_current_seller)):
    return APIResponse(data={
        "name": ctx.user.name,
        "email": ctx.user.email,
        "store_name": ctx.profile.store_name,
        "status": ctx.profile.status,
    })


@router.get("/dashboard")
def seller_dashboard(ctx: SellerContext = Depends(get_current_seller), db: Session = Depends(get_db)):
    own = _own_products(db, ctx)
    total = own.count()
    active = own.filter(Product.is_active.is_(True)).count()
    out_of_stock = own.filter(Product.is_active.is_(True), Product.stock_quantity == 0).count()
    low_stock = own.filter(
        Product.is_active.is_(True),
        Product.stock_quantity > 0,
        Product.stock_quantity <= LOW_STOCK_THRESHOLD,
    ).count()

    seller_pids = db.query(Product.product_id).filter(Product.seller_id == ctx.user.id)
    totals = (
        db.query(
            func.count(func.distinct(OrderItem.order_id)),
            func.coalesce(func.sum(OrderItem.quantity), 0),
            func.coalesce(func.sum(OrderItem.line_total), 0),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .filter(OrderItem.product_id.in_(seller_pids), Order.status.in_(PAID_STATUSES))
        .one()
    )

    return APIResponse(data={
        "store_name": ctx.profile.store_name,
        "products": {"total": total, "active": active, "low_stock": low_stock, "out_of_stock": out_of_stock},
        "sales": {
            "orders": int(totals[0]),
            "units_sold": int(totals[1]),
            "revenue": float(totals[2]),
        },
        "low_stock_threshold": LOW_STOCK_THRESHOLD,
    })


@router.get("/products")
def list_products(
    search: str | None = Query(default=None, max_length=100),
    include_inactive: bool = True,
    sort: str = "newest",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    ctx: SellerContext = Depends(get_current_seller),
    db: Session = Depends(get_db),
):
    query = _own_products(db, ctx)
    if not include_inactive:
        query = query.filter(Product.is_active.is_(True))
    if search and search.strip():
        like = f"%{escape_like(search.strip())}%"
        query = query.filter(Product.name.ilike(like, escape="\\") | Product.sku.ilike(like, escape="\\"))

    total = query.count()
    rows = apply_sort(query, sort if sort in {"newest", "price_asc", "price_desc", "name"} else "newest") \
        .offset((page - 1) * page_size).limit(page_size).all()

    return APIResponse(data={
        "items": [{**product_to_dict(p), "is_active": p.is_active} for p in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
    })


@router.post("/products", status_code=201)
def create_product(
    data: ProductWrite,
    background: BackgroundTasks,
    ctx: SellerContext = Depends(get_current_seller),
    db: Session = Depends(get_db),
):
    product_id = f"DS-{uuid.uuid4().hex[:10].upper()}"
    product = Product(
        product_id=product_id,
        sku=product_id,
        seller_id=ctx.user.id,
        is_demo=False,
        name="", description="", category="", subcategory="", price=data.price,
    )
    _apply(product, data)
    try:
        db.add(product)
        db.commit()
        db.refresh(product)
    except Exception:
        db.rollback()
        raise

    if product.is_active:
        background.add_task(_reindex, product.product_id)

    return APIResponse(data={**product_to_dict(product), "is_active": product.is_active})


@router.get("/products/{product_id}")
def get_product(product_id: str, ctx: SellerContext = Depends(get_current_seller), db: Session = Depends(get_db)):
    product = _get_owned(db, ctx, product_id)
    return APIResponse(data={**product_to_dict(product), "is_active": product.is_active})


@router.put("/products/{product_id}")
def update_product(
    product_id: str,
    data: ProductWrite,
    background: BackgroundTasks,
    ctx: SellerContext = Depends(get_current_seller),
    db: Session = Depends(get_db),
):
    product = _get_owned(db, ctx, product_id)
    try:
        _apply(product, data)
        db.commit()
        db.refresh(product)
    except Exception:
        db.rollback()
        raise

    if product.is_active:
        background.add_task(_reindex, product.product_id)

    return APIResponse(data={**product_to_dict(product), "is_active": product.is_active})


@router.delete("/products/{product_id}")
def delete_product(product_id: str, ctx: SellerContext = Depends(get_current_seller), db: Session = Depends(get_db)):
    """Soft delete: order history keeps referencing the product."""
    product = _get_owned(db, ctx, product_id)
    product.is_active = False
    db.commit()
    return APIResponse(data={"product_id": product_id, "is_active": False})


@router.get("/orders")
def seller_orders(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    ctx: SellerContext = Depends(get_current_seller),
    db: Session = Depends(get_db),
):
    seller_pids = db.query(Product.product_id).filter(Product.seller_id == ctx.user.id)
    base = (
        db.query(OrderItem, Order)
        .join(Order, Order.id == OrderItem.order_id)
        .filter(OrderItem.product_id.in_(seller_pids), Order.status.in_(PAID_STATUSES))
    )
    total = base.count()
    rows = base.order_by(Order.id.desc()).offset((page - 1) * page_size).limit(page_size).all()

    return APIResponse(data={
        "items": [
            {
                "order_number": order.order_number,
                "status": order.status,
                "placed_at": order.created_at.isoformat() if order.created_at else None,
                "product_id": item.product_id,
                "product_name": item.product_name,
                "quantity": item.quantity,
                "selected_size": item.selected_size,
                "selected_color": item.selected_color,
                "line_total": float(item.line_total),
                "ship_to_city": order.city,
            }
            for item, order in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
    })
