"""Order/payment state transitions shared by the browser verify-payment call and
the Razorpay webhook, so both paths behave identically and are idempotent."""
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.order import Order, OrderItem
from app.models.payment import Payment
from app.models.product import Product

logger = logging.getLogger(__name__)

PENDING_ORDER_TTL = timedelta(hours=24)
ORDER_PREFIX = "DS"


def finalize_paid_order(db: Session, order: Order, payment: Payment, razorpay_payment_id: str) -> bool:
    """Mark an order paid + confirmed and decrement tracked stock.

    Returns True if this call performed the transition, False if the order was
    already confirmed (idempotent). Caller commits.
    """
    if payment.status == "paid" and order.status == "confirmed":
        return False

    payment.razorpay_payment_id = razorpay_payment_id
    payment.status = "paid"
    order.status = "confirmed"

    items = db.query(OrderItem).filter(OrderItem.order_id == order.id).all()
    for item in items:
        product = (
            db.query(Product)
            .filter(Product.product_id == item.product_id)
            .with_for_update()
            .first()
        )
        if product is None or product.stock_quantity is None:
            continue
        if product.stock_quantity < item.quantity:
            # Money is already captured; never fail the order, flag for the seller.
            logger.warning(
                "Oversold product %s on order %s (stock %s, qty %s)",
                product.product_id, order.order_number, product.stock_quantity, item.quantity,
            )
        product.stock_quantity = max(0, product.stock_quantity - item.quantity)
    return True


def expire_stale_orders(db: Session, user_id: int) -> int:
    """Close this customer's abandoned checkouts so they don't pile up."""
    cutoff = datetime.now(timezone.utc) - PENDING_ORDER_TTL
    stale = (
        db.query(Order)
        .filter(
            Order.user_id == user_id,
            Order.status == "pending_payment",
            Order.created_at < cutoff,
        )
        .all()
    )
    for order in stale:
        order.status = "expired"
        payment = db.query(Payment).filter(Payment.order_id == order.id).first()
        if payment and payment.status == "created":
            payment.status = "expired"
    return len(stale)


def item_signature(rows) -> list[tuple]:
    """Order-independent fingerprint of (product, qty, size, colour) tuples."""
    return sorted(
        (str(pid), int(qty), size or "", color or "")
        for pid, qty, size, color in rows
    )
