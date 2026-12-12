"""Razorpay webhook: signature, idempotency, amount checks and status transitions."""
import json

import pytest

from app.core.config import settings
from app.models.order import Order
from app.models.payment import Payment
from app.models.product import Product
from conftest import WEBHOOK_SECRET, auth, make_address, make_product, make_user, sign_webhook, webhook_body

URL = "/api/webhooks/razorpay"


@pytest.fixture
def checkout(client, session, fake_rzp, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", WEBHOOK_SECRET)
    user = make_user(session)
    address = make_address(session, user)
    make_product(session, "P1", price=999, stock_quantity=10)
    data = client.post("/api/orders/create", headers=auth(user), json={
        "address_id": address.id, "items": [{"product_id": "P1", "quantity": 2, "selected_size": "M"}]}).json()["data"]
    return {"user": user, "order": data, "rzp": data["razorpay_order_id"], "amount": data["amount"]}


def post(client, body: bytes, headers=None):
    return client.post(URL, content=body, headers=headers if headers is not None else sign_webhook(body))


def state(session):
    session.expire_all()
    return session.query(Order).one().status, session.query(Payment).one().status, session.query(Product).one().stock_quantity


def test_webhook_is_unavailable_without_a_secret(client, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "")
    assert post(client, b"{}").status_code == 503


@pytest.mark.parametrize("headers", [{}, {"X-Razorpay-Signature": "deadbeef"}, {"X-Razorpay-Signature": ""}])
def test_missing_or_wrong_signature_is_rejected(client, session, checkout, headers):
    body = webhook_body("payment.captured", checkout["rzp"], "pay_1", checkout["amount"])
    assert post(client, body, headers=headers).status_code == 400
    assert state(session) == ("pending_payment", "created", 10)


def test_signature_for_a_different_body_or_secret_is_rejected(client, session, checkout):
    body = webhook_body("payment.captured", checkout["rzp"], "pay_1", checkout["amount"])
    tampered = webhook_body("payment.captured", checkout["rzp"], "pay_1", 100)
    assert post(client, tampered, headers=sign_webhook(body)).status_code == 400
    assert post(client, body, headers=sign_webhook(body, "other-secret")).status_code == 400
    assert state(session)[0] == "pending_payment"


def test_malformed_but_correctly_signed_payload_is_a_400(client, checkout):
    assert post(client, b"not json").status_code == 400


def test_captured_event_confirms_the_order_and_decrements_stock_once(client, session, checkout):
    body = webhook_body("payment.captured", checkout["rzp"], "pay_1", checkout["amount"])
    assert post(client, body).status_code == 200
    assert state(session) == ("confirmed", "paid", 8)
    for _ in range(3):                                    # Razorpay retries / duplicate deliveries
        assert post(client, body).status_code == 200
    assert state(session) == ("confirmed", "paid", 8)


def test_order_paid_event_also_confirms(client, session, checkout):
    assert post(client, webhook_body("order.paid", checkout["rzp"], "pay_1", checkout["amount"])).status_code == 200
    assert state(session)[0] == "confirmed"


@pytest.mark.parametrize("amount,currency", [(1, "INR"), (None, "USD")])
def test_wrong_amount_or_currency_never_confirms(client, session, checkout, amount, currency):
    body = webhook_body("payment.captured", checkout["rzp"], "pay_1", amount or checkout["amount"], currency)
    assert post(client, body).status_code == 200            # acknowledged (no retry storm) but ignored
    assert state(session)[0] == "pending_payment"


def test_failed_event_marks_payment_failed_and_a_later_success_still_confirms(client, session, checkout):
    assert post(client, webhook_body("payment.failed", checkout["rzp"], "pay_bad", checkout["amount"])).status_code == 200
    assert state(session)[:2] == ("payment_failed", "failed")
    assert post(client, webhook_body("payment.captured", checkout["rzp"], "pay_ok", checkout["amount"])).status_code == 200
    assert state(session) == ("confirmed", "paid", 8)


def test_failed_event_after_payment_never_downgrades_a_paid_order(client, session, checkout):
    post(client, webhook_body("payment.captured", checkout["rzp"], "pay_ok", checkout["amount"]))
    post(client, webhook_body("payment.failed", checkout["rzp"], "pay_bad", checkout["amount"]))
    assert state(session)[:2] == ("confirmed", "paid")


def test_failed_payment_can_be_retried_through_browser_verification(client, session, checkout, fake_rzp):
    post(client, webhook_body("payment.failed", checkout["rzp"], "pay_bad", checkout["amount"]))
    fake_rzp.captured("pay_ok", checkout["rzp"], checkout["amount"])
    r = client.post("/api/orders/verify-payment", headers=auth(checkout["user"]), json={
        "order_id": checkout["order"]["order_id"], "razorpay_order_id": checkout["rzp"],
        "razorpay_payment_id": "pay_ok", "razorpay_signature": "valid-signature"})
    assert r.status_code == 200 and state(session)[:2] == ("confirmed", "paid")


def test_webhook_then_browser_verification_do_not_double_apply(client, session, checkout, fake_rzp):
    post(client, webhook_body("payment.captured", checkout["rzp"], "pay_1", checkout["amount"]))
    fake_rzp.captured("pay_1", checkout["rzp"], checkout["amount"])
    r = client.post("/api/orders/verify-payment", headers=auth(checkout["user"]), json={
        "order_id": checkout["order"]["order_id"], "razorpay_order_id": checkout["rzp"],
        "razorpay_payment_id": "pay_1", "razorpay_signature": "valid-signature"})
    assert r.status_code == 200 and state(session) == ("confirmed", "paid", 8)


def test_unknown_order_and_unsupported_events_are_acknowledged_and_ignored(client, session, checkout):
    assert post(client, webhook_body("payment.captured", "order_unknown", "pay_1", 5)).status_code == 200
    unsupported = json.dumps({"event": "refund.created", "payload": {}}).encode()
    assert post(client, unsupported).status_code == 200
    assert state(session) == ("pending_payment", "created", 10)
