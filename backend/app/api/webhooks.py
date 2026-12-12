"""Razorpay webhooks.

Configure in the Razorpay dashboard:  POST {API}/api/webhooks/razorpay
Events: payment.captured, order.paid, payment.failed
and set RAZORPAY_WEBHOOK_SECRET to the same secret.

This makes payment confirmation independent of the customer's browser: if the
tab is closed after paying, the order is still confirmed.
"""
import json
import logging

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from app.api.orders import _send_confirmation
from app.core.config import settings
from app.db.session import SessionLocal
from app.exceptions.exceptions import ServiceUnavailableException
from app.models.order import Order
from app.models.payment import Payment
from app.services.order_service import finalize_paid_order
from app.services.razorpay_utils import verify_webhook_signature

router = APIRouter()
logger = logging.getLogger(__name__)


def _process(event: dict) -> int | None:
    """Apply the event. Returns the order id if newly confirmed."""
    name = event.get("event")
    entity = (((event.get("payload") or {}).get("payment") or {}).get("entity")) or {}
    razorpay_order_id = entity.get("order_id")
    payment_id = entity.get("id")

    if name not in {"payment.captured", "order.paid", "payment.failed"} or not razorpay_order_id:
        return None

    with SessionLocal() as db:
        payment = (
            db.query(Payment)
            .filter(Payment.razorpay_order_id == razorpay_order_id)
            .with_for_update()
            .first()
        )
        if not payment:
            logger.warning("Webhook for unknown Razorpay order %s", razorpay_order_id)
            return None

        order = db.query(Order).filter(Order.id == payment.order_id).with_for_update().first()
        if not order:
            return None

        try:
            if name in {"payment.captured", "order.paid"}:
                if int(entity.get("amount", 0)) != payment.amount_paise or entity.get("currency") != payment.currency:
                    logger.error("Webhook amount/currency mismatch for order %s", order.order_number)
                    return None
                changed = finalize_paid_order(db, order, payment, payment_id)
                db.commit()
                return order.id if changed else None

            if payment.status == "created":  # payment.failed: customer may retry
                payment.status = "failed"
                if order.status == "pending_payment":
                    order.status = "payment_failed"
                db.commit()
        except Exception:
            db.rollback()
            raise
    return None


@router.post("/razorpay")
async def razorpay_webhook(request: Request, background: BackgroundTasks):
    secret = settings.RAZORPAY_WEBHOOK_SECRET
    if not secret:
        raise ServiceUnavailableException("WEBHOOK_UNAVAILABLE", "Webhook secret is not configured.")

    body = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")

    if not verify_webhook_signature(body, signature, secret):
        raise HTTPException(status_code=400, detail="Invalid signature")

    try:
        event = json.loads(body)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid payload")

    confirmed_order_id = await run_in_threadpool(_process, event)
    if confirmed_order_id:
        background.add_task(_send_confirmation, confirmed_order_id)

    return {"status": "ok"}
