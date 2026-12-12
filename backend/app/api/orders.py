import logging
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_customer
from app.db.session import SessionLocal, get_db
from app.exceptions.exceptions import ServiceUnavailableException
from app.models.address import Address
from app.models.order import Order, OrderItem
from app.models.payment import Payment
from app.models.product import Product
from app.models.user import User
from app.schemas.common import APIResponse
from app.schemas.order import CreateOrderRequest, VerifyPaymentRequest
from app.services import email_service
from app.services.order_service import (
    ORDER_PREFIX,
    expire_stale_orders,
    finalize_paid_order,
    item_signature,
)

router = APIRouter()
logger = logging.getLogger(__name__)

REUSE_WINDOW = timedelta(minutes=30)


def get_razorpay_client():
    if not settings.razorpay_configured:
        raise ServiceUnavailableException(
            "PAYMENTS_UNAVAILABLE", "Online payments are not configured right now."
        )
    import razorpay

    client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
    _apply_timeout(client)
    return client


def _apply_timeout(client) -> None:
    """Give every Razorpay HTTP call a bounded timeout (a hung provider must not hang the API).

    Best effort: if the SDK's session is not a requests.Session this is skipped rather than
    breaking payments.
    """
    try:
        from requests.adapters import HTTPAdapter

        timeout = settings.EXTERNAL_TIMEOUT_SECONDS

        class _TimeoutAdapter(HTTPAdapter):
            def send(self, request, **kwargs):
                if kwargs.get("timeout") is None:
                    kwargs["timeout"] = timeout
                return super().send(request, **kwargs)

        client.session.mount("https://", _TimeoutAdapter())
    except Exception:  # pragma: no cover - defensive
        logger.warning("Could not apply Razorpay request timeout", exc_info=True)


def money(value):
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _payment_payload(order: Order, payment: Payment, user: User, phone: str) -> dict:
    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "amount": payment.amount_paise,
        "currency": payment.currency,
        "razorpay_order_id": payment.razorpay_order_id,
        "razorpay_key_id": settings.RAZORPAY_KEY_ID,
        "customer": {"name": user.name, "email": user.email, "phone": user.phone or phone},
    }


def _send_confirmation(order_id: int) -> None:
    """Background task: own session, never raises."""
    try:
        with SessionLocal() as db:
            order = db.query(Order).filter(Order.id == order_id).first()
            if not order:
                return
            user = db.query(User).filter(User.id == order.user_id).first()
            items = db.query(OrderItem).filter(OrderItem.order_id == order.id).all()
            if not user:
                return
            email_service.safe_send(
                email_service.send_order_confirmation_email,
                user.email,
                user.name,
                order.order_number,
                order.total_amount,
                [
                    {
                        "name": i.product_name,
                        "variant": " / ".join(v for v in (i.selected_size, i.selected_color) if v),
                        "quantity": i.quantity,
                        "line_total": i.line_total,
                    }
                    for i in items
                ],
            )
    except Exception:
        logger.exception("Order confirmation email failed for order %s", order_id)


@router.post("/create")
def create_order(
    request: CreateOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_customer),
):
    address = db.query(Address).filter(
        Address.id == request.address_id,
        Address.user_id == current_user.id,
    ).first()

    if not address:
        raise HTTPException(status_code=404, detail="Delivery address not found")

    # The same product may appear several times with different size/colour,
    # but an identical variant must be a single line.
    variants = [(i.product_id, i.selected_size or "", i.selected_color or "") for i in request.items]
    if len(variants) != len(set(variants)):
        raise HTTPException(
            status_code=422,
            detail="Identical items must be combined into one cart line",
        )

    requested_ids = list(dict.fromkeys(item.product_id for item in request.items))

    products = db.query(Product).filter(
        Product.product_id.in_(requested_ids),
        Product.is_active.is_(True),
    ).all()
    product_map = {product.product_id: product for product in products}

    if len(product_map) != len(requested_ids):
        raise HTTPException(status_code=400, detail="One or more products are unavailable")

    # Total quantity per product for the stock check (variants share stock).
    wanted_qty: dict[str, int] = {}
    for item in request.items:
        wanted_qty[item.product_id] = wanted_qty.get(item.product_id, 0) + item.quantity

    for pid, qty in wanted_qty.items():
        product = product_map[pid]
        if product.stock_quantity is not None and qty > product.stock_quantity:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"{product.name} is out of stock"
                    if product.stock_quantity == 0
                    else f"Only {product.stock_quantity} left of {product.name}"
                ),
            )

    subtotal = Decimal("0.00")
    order_items = []

    for requested in request.items:
        product = product_map[requested.product_id]

        if requested.selected_size:
            available_sizes = product.available_sizes or []
            if available_sizes and requested.selected_size not in available_sizes:
                raise HTTPException(status_code=422, detail=f"Invalid size for {product.name}")

        if requested.selected_color:
            available_colors = product.colors or []
            if available_colors and requested.selected_color not in available_colors:
                raise HTTPException(status_code=422, detail=f"Invalid color for {product.name}")

        unit_price = money(product.price)

        if unit_price <= 0:
            raise HTTPException(status_code=422, detail=f"Invalid price for {product.name}")

        line_total = money(unit_price * requested.quantity)
        subtotal += line_total

        order_items.append({
            "product_id": product.product_id,
            "product_name": product.name,
            "sku": product.sku,
            "image_url": product.image_url,
            "quantity": requested.quantity,
            "selected_size": requested.selected_size,
            "selected_color": requested.selected_color,
            "unit_price": unit_price,
            "line_total": line_total,
        })

    subtotal = money(subtotal)
    shipping = Decimal("0.00")
    total = money(subtotal + shipping)
    amount_paise = int(total * 100)

    if amount_paise < 100:
        raise HTTPException(status_code=422, detail="Order amount must be at least INR 1")

    client = get_razorpay_client()  # 503 early if payments are not configured

    try:
        expire_stale_orders(db, current_user.id)

        # Retry after closing the payment window: reuse the still-open order
        # instead of leaving an orphaned pending order behind.
        recent = db.query(Order).filter(
            Order.user_id == current_user.id,
            Order.status == "pending_payment",
            Order.address_id == address.id,
            Order.total_amount == total,
            Order.created_at > datetime.now(timezone.utc) - REUSE_WINDOW,
        ).order_by(Order.id.desc()).first()

        if recent:
            existing = db.query(OrderItem).filter(OrderItem.order_id == recent.id).all()
            same_items = item_signature(
                (i.product_id, i.quantity, i.selected_size, i.selected_color) for i in existing
            ) == item_signature(
                (i["product_id"], i["quantity"], i["selected_size"], i["selected_color"]) for i in order_items
            )
            open_payment = db.query(Payment).filter(
                Payment.order_id == recent.id, Payment.status == "created"
            ).first()
            if same_items and open_payment:
                db.commit()
                return APIResponse(data=_payment_payload(recent, open_payment, current_user, address.phone))

        order_number = f"{ORDER_PREFIX}-{uuid.uuid4().hex[:12].upper()}"

        order = Order(
            order_number=order_number,
            user_id=current_user.id,
            address_id=address.id,
            recipient_name=address.recipient_name,
            phone=address.phone,
            address_line1=address.address_line1,
            address_line2=address.address_line2,
            landmark=address.landmark,
            city=address.city,
            state=address.state,
            postal_code=address.postal_code,
            country=address.country,
            subtotal=subtotal,
            shipping_amount=shipping,
            total_amount=total,
            currency="INR",
            status="pending_payment",
        )

        db.add(order)
        db.flush()

        for item_data in order_items:
            db.add(OrderItem(order_id=order.id, **item_data))

        razorpay_order = client.order.create(data={
            "amount": amount_paise,
            "currency": "INR",
            "receipt": order_number,
            "payment_capture": 1,
            "notes": {
                "internal_order_id": str(order.id),
                "customer_id": str(current_user.id),
            },
        })

        payment = Payment(
            order_id=order.id,
            provider="razorpay",
            razorpay_order_id=razorpay_order["id"],
            amount_paise=amount_paise,
            currency="INR",
            status="created",
        )

        db.add(payment)
        db.commit()
        db.refresh(order)
        db.refresh(payment)

        return APIResponse(data=_payment_payload(order, payment, current_user, address.phone))

    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        logger.exception("Razorpay order creation failed")
        raise HTTPException(
            status_code=502,
            detail="Unable to create payment order. Please try again.",
        ) from exc


def _serialize_items(items) -> list[dict]:
    return [{
        "product_id": i.product_id, "product_name": i.product_name,
        "sku": i.sku, "image_url": i.image_url, "quantity": i.quantity,
        "selected_size": i.selected_size, "selected_color": i.selected_color,
        "unit_price": float(i.unit_price), "line_total": float(i.line_total),
    } for i in items]


@router.get("/my")
def list_my_orders(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_customer),
):
    orders = db.query(Order).filter(
        Order.user_id == current_user.id
    ).order_by(Order.created_at.desc(), Order.id.desc()).offset(offset).limit(limit).all()

    ids = [o.id for o in orders]
    items_by_order: dict[int, list] = {}
    payments_by_order: dict[int, Payment] = {}

    if ids:  # two queries total instead of two per order
        for item in db.query(OrderItem).filter(OrderItem.order_id.in_(ids)).order_by(OrderItem.id).all():
            items_by_order.setdefault(item.order_id, []).append(item)
        for pay in db.query(Payment).filter(Payment.order_id.in_(ids)).all():
            payments_by_order.setdefault(pay.order_id, pay)

    data = []
    for order in orders:
        items = items_by_order.get(order.id, [])
        payment = payments_by_order.get(order.id)
        data.append({
            "id": order.id, "order_number": order.order_number,
            "created_at": order.created_at, "status": order.status,
            "subtotal": float(order.subtotal),
            "shipping_amount": float(order.shipping_amount),
            "total_amount": float(order.total_amount), "currency": order.currency,
            "payment_status": payment.status if payment else "unavailable",
            "items_count": sum(i.quantity for i in items),
            "items": _serialize_items(items),
        })
    return APIResponse(data=data)


@router.get("/{order_id}")
def get_my_order(order_id: int, db: Session = Depends(get_db),
                 current_user: User = Depends(get_current_customer)):
    order = db.query(Order).filter(
        Order.id == order_id, Order.user_id == current_user.id
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    payment = db.query(Payment).filter(Payment.order_id == order.id).first()
    items = db.query(OrderItem).filter(OrderItem.order_id == order.id).all()
    return APIResponse(data={
        "id": order.id, "order_number": order.order_number,
        "created_at": order.created_at, "updated_at": order.updated_at,
        "status": order.status, "subtotal": float(order.subtotal),
        "shipping_amount": float(order.shipping_amount),
        "total_amount": float(order.total_amount), "currency": order.currency,
        "payment": ({
            "provider": payment.provider, "status": payment.status,
            "payment_id": payment.razorpay_payment_id,
        } if payment else None),
        "delivery": {
            "recipient_name": order.recipient_name, "phone": order.phone,
            "address_line1": order.address_line1, "address_line2": order.address_line2,
            "landmark": order.landmark, "city": order.city, "state": order.state,
            "postal_code": order.postal_code, "country": order.country,
        },
        "items": _serialize_items(items),
    })


@router.post("/verify-payment")
def verify_payment(
    request: VerifyPaymentRequest,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_customer),
):
    # Step 1 - read-only validation. No row locks are held while we talk to Razorpay.
    order = db.query(Order).filter(
        Order.id == request.order_id,
        Order.user_id == current_user.id,
    ).first()

    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    payment = db.query(Payment).filter(Payment.order_id == order.id).first()

    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")

    if payment.razorpay_order_id != request.razorpay_order_id:
        raise HTTPException(status_code=400, detail="Payment order mismatch")

    def ok():
        return APIResponse(data={
            "verified": True,
            "order_id": order.id,
            "order_number": order.order_number,
            "status": order.status,
        })

    if payment.status == "paid" and order.status == "confirmed":
        # Webhook may have confirmed it first: report success to the browser.
        if payment.razorpay_payment_id in (None, request.razorpay_payment_id):
            return ok()
        raise HTTPException(status_code=409, detail="Order already paid")

    if payment.status not in ("created", "failed"):
        # "failed" is allowed: Razorpay lets the customer retry inside the same
        # payment order, and a later successful attempt must still confirm it.
        raise HTTPException(status_code=409, detail="Payment cannot be verified")

    order_pk = order.id
    expected_amount = payment.amount_paise
    expected_currency = payment.currency
    expected_rzp_order = payment.razorpay_order_id

    # Step 2 - provider calls (signature + fetch), outside any lock.
    client = get_razorpay_client()
    try:
        client.utility.verify_payment_signature({
            "razorpay_order_id": request.razorpay_order_id,
            "razorpay_payment_id": request.razorpay_payment_id,
            "razorpay_signature": request.razorpay_signature,
        })
        razorpay_payment = client.payment.fetch(request.razorpay_payment_id)
    except Exception as exc:
        db.rollback()
        logger.warning("Razorpay payment verification failed for order %s", order.order_number)
        raise HTTPException(status_code=400, detail="Payment verification failed") from exc

    if razorpay_payment.get("order_id") != expected_rzp_order:
        raise HTTPException(status_code=400, detail="Payment order mismatch")

    if int(razorpay_payment.get("amount", 0)) != expected_amount:
        raise HTTPException(status_code=400, detail="Payment amount mismatch")

    if razorpay_payment.get("currency") != expected_currency:
        raise HTTPException(status_code=400, detail="Payment currency mismatch")

    if razorpay_payment.get("status") != "captured":
        # Not an error the customer can fix: the Razorpay webhook confirms
        # the order as soon as the capture lands.
        raise HTTPException(
            status_code=409,
            detail="Payment received and is being confirmed. Check My Orders in a minute.",
        )

    # Step 3 - short critical section: lock, re-check (the webhook may have won), finalise.
    try:
        order = db.query(Order).filter(Order.id == order_pk).populate_existing().with_for_update().first()
        payment = db.query(Payment).filter(Payment.order_id == order_pk).populate_existing().with_for_update().first()

        if payment.status == "paid" and order.status == "confirmed":
            return ok()

        changed = finalize_paid_order(db, order, payment, request.razorpay_payment_id)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        logger.exception("Finalising order %s failed", order_pk)
        raise HTTPException(status_code=500, detail="Could not confirm the order. If you were charged it will be confirmed automatically.") from exc

    if changed:
        background.add_task(_send_confirmation, order.id)

    return ok()
