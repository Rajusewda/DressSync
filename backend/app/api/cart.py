from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_customer
from app.db.session import get_db
from app.models.cart_item import CartItem
from app.models.user import User
from app.models.wishlist_item import WishlistItem
from app.schemas.common import APIResponse
from app.services.catalog import active_products_by_ids, product_to_dict

router = APIRouter()

MAX_LINE_QTY = 20
MAX_LINES = 60


class CartLine(BaseModel):
    product_id: str = Field(min_length=1, max_length=100)
    quantity: int = Field(default=1, ge=1, le=MAX_LINE_QTY)
    selected_size: str | None = Field(default=None, max_length=50)
    selected_color: str | None = Field(default=None, max_length=100)


class CartPayload(BaseModel):
    items: list[CartLine] = Field(default_factory=list, max_length=MAX_LINES)


class WishlistPayload(BaseModel):
    product_ids: list[str] = Field(default_factory=list, max_length=200)


def _key(line: CartLine) -> tuple:
    return (line.product_id, line.selected_size or "", line.selected_color or "")


def _dedupe(lines: list[CartLine]) -> list[CartLine]:
    merged: dict[tuple, CartLine] = {}
    for line in lines:
        k = _key(line)
        if k in merged:
            merged[k].quantity = min(MAX_LINE_QTY, merged[k].quantity + line.quantity)
        else:
            merged[k] = line.model_copy()
    return list(merged.values())


def _serialize_cart(db: Session, user_id: int) -> list[dict]:
    rows = db.query(CartItem).filter(CartItem.user_id == user_id).order_by(CartItem.id.asc()).all()
    products = active_products_by_ids(db, [r.product_id for r in rows])
    out = []
    for row in rows:
        product = products.get(row.product_id)
        if product is None:
            continue  # delisted products silently drop out of the cart view
        qty = row.quantity
        if product.stock_quantity is not None:
            qty = max(1, min(qty, product.stock_quantity)) if product.stock_quantity > 0 else row.quantity
        out.append({
            **product_to_dict(product),
            "quantity": qty,
            "selectedSize": row.selected_size,
            "selectedColor": row.selected_color,
        })
    return out


def _replace_cart(db: Session, user_id: int, lines: list[CartLine]) -> None:
    lines = _dedupe(lines)
    valid = active_products_by_ids(db, [line_item.product_id for line_item in lines])
    db.query(CartItem).filter(CartItem.user_id == user_id).delete(synchronize_session=False)
    for line in lines:
        if line.product_id not in valid:
            continue
        db.add(CartItem(
            user_id=user_id,
            product_id=line.product_id,
            selected_size=line.selected_size or "",
            selected_color=line.selected_color or "",
            quantity=line.quantity,
        ))


@router.get("/cart")
def get_cart(user: User = Depends(get_current_customer), db: Session = Depends(get_db)):
    return APIResponse(data={"items": _serialize_cart(db, user.id)})


@router.put("/cart")
def put_cart(payload: CartPayload, user: User = Depends(get_current_customer), db: Session = Depends(get_db)):
    try:
        _replace_cart(db, user.id, payload.items)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return APIResponse(data={"items": _serialize_cart(db, user.id)})


@router.post("/cart/merge")
def merge_cart(payload: CartPayload, user: User = Depends(get_current_customer), db: Session = Depends(get_db)):
    """Merge a guest (localStorage) cart into the account cart after sign-in."""
    try:
        existing = [
            CartLine(
                product_id=r.product_id, quantity=r.quantity,
                selected_size=r.selected_size or None, selected_color=r.selected_color or None,
            )
            for r in db.query(CartItem).filter(CartItem.user_id == user.id).all()
        ]
        _replace_cart(db, user.id, existing + payload.items)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return APIResponse(data={"items": _serialize_cart(db, user.id)})


def _serialize_wishlist(db: Session, user_id: int) -> list[dict]:
    rows = db.query(WishlistItem).filter(WishlistItem.user_id == user_id).order_by(WishlistItem.id.asc()).all()
    products = active_products_by_ids(db, [r.product_id for r in rows])
    return [product_to_dict(products[r.product_id]) for r in rows if r.product_id in products]


def _replace_wishlist(db: Session, user_id: int, product_ids: list[str]) -> None:
    ids = list(dict.fromkeys(i.strip() for i in product_ids if i and i.strip()))
    valid = active_products_by_ids(db, ids)
    db.query(WishlistItem).filter(WishlistItem.user_id == user_id).delete(synchronize_session=False)
    for pid in ids:
        if pid in valid:
            db.add(WishlistItem(user_id=user_id, product_id=pid))


@router.get("/wishlist")
def get_wishlist(user: User = Depends(get_current_customer), db: Session = Depends(get_db)):
    return APIResponse(data={"items": _serialize_wishlist(db, user.id)})


@router.put("/wishlist")
def put_wishlist(payload: WishlistPayload, user: User = Depends(get_current_customer), db: Session = Depends(get_db)):
    try:
        _replace_wishlist(db, user.id, payload.product_ids)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return APIResponse(data={"items": _serialize_wishlist(db, user.id)})


@router.post("/wishlist/merge")
def merge_wishlist(payload: WishlistPayload, user: User = Depends(get_current_customer), db: Session = Depends(get_db)):
    try:
        current = [r.product_id for r in db.query(WishlistItem).filter(WishlistItem.user_id == user.id).all()]
        _replace_wishlist(db, user.id, current + payload.product_ids)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return APIResponse(data={"items": _serialize_wishlist(db, user.id)})
