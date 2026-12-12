"""Order creation and the browser-side payment verification flow (Razorpay is faked)."""
import pytest

from app.models.order import Order
from app.models.payment import Payment
from app.models.product import Product
from conftest import auth, make_address, make_product, make_user


@pytest.fixture
def shop(session):
    user = make_user(session)
    return {"user": user, "address": make_address(session, user), "product": make_product(session, "P1", price=999)}


def create(client, shop, items=None, address_id=None, headers=None):
    return client.post("/api/orders/create", headers=headers or auth(shop["user"]), json={
        "address_id": address_id or shop["address"].id,
        "items": items or [{"product_id": "P1", "quantity": 2, "selected_size": "M", "selected_color": "Blue"}],
    })


def verify(client, shop, order, payment_id="pay_1", signature="valid-signature", rzp_order_id=None):
    return client.post("/api/orders/verify-payment", headers=auth(shop["user"]), json={
        "order_id": order["order_id"], "razorpay_order_id": rzp_order_id or order["razorpay_order_id"],
        "razorpay_payment_id": payment_id, "razorpay_signature": signature})


# ----------------------------------------------------------------------------------- creation
def test_payments_unconfigured_returns_503_and_creates_nothing(client, session, shop):
    r = create(client, shop)
    assert r.status_code == 503 and r.json()["error"]["code"] == "PAYMENTS_UNAVAILABLE"
    assert session.query(Order).count() == 0


def test_create_order_computes_totals_server_side(client, session, shop, fake_rzp):
    r = client.post("/api/orders/create", headers=auth(shop["user"]), json={
        "address_id": shop["address"].id,
        "items": [{"product_id": "P1", "quantity": 2, "selected_size": "M", "selected_color": "Blue", "price": 1,
                   "unit_price": 1, "total": 1}]})                      # client-sent prices must be ignored
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["amount"] == 2 * 99900 and data["currency"] == "INR" and data["order_number"].startswith("DS-")
    assert data["razorpay_key_id"] == "rzp_test_dummy" and "secret" not in str(data).lower()
    assert fake_rzp.orders[0]["amount"] == 199800 and fake_rzp.orders[0]["receipt"] == data["order_number"]
    order = session.query(Order).one()
    assert float(order.subtotal) == float(order.total_amount) == 1998.0 and order.status == "pending_payment"
    assert session.query(Payment).one().status == "created"


def test_same_product_in_two_sizes_is_one_order(client, session, shop, fake_rzp):
    r = create(client, shop, items=[
        {"product_id": "P1", "quantity": 1, "selected_size": "M"}, {"product_id": "P1", "quantity": 1, "selected_size": "L"}])
    assert r.status_code == 200 and r.json()["data"]["amount"] == 2 * 99900


@pytest.mark.parametrize("items,status", [
    ([{"product_id": "P1", "quantity": 1}, {"product_id": "P1", "quantity": 1}], 422),   # identical variant twice
    ([{"product_id": "NOPE", "quantity": 1}], 400),
    ([{"product_id": "P1", "quantity": 1, "selected_size": "XXXL"}], 422),
    ([{"product_id": "P1", "quantity": 1, "selected_color": "Purple"}], 422),
    ([{"product_id": "P1", "quantity": 0}], 422),
    ([{"product_id": "P1", "quantity": 21}], 422),
    ([], 422),
])
def test_invalid_order_items_are_rejected_without_side_effects(client, session, shop, fake_rzp, items, status):
    r = client.post("/api/orders/create", headers=auth(shop["user"]),
                    json={"address_id": shop["address"].id, "items": items})
    assert r.status_code == status
    assert session.query(Order).count() == 0 and not fake_rzp.orders


def test_inactive_product_cannot_be_ordered(client, session, shop, fake_rzp):
    session.query(Product).update({"is_active": False})
    session.commit()
    assert create(client, shop).status_code == 400


def test_stock_is_validated_across_variants(client, session, shop, fake_rzp):
    session.query(Product).update({"stock_quantity": 3})
    session.commit()
    two_sizes = [{"product_id": "P1", "quantity": 2, "selected_size": "M"}, {"product_id": "P1", "quantity": 2, "selected_size": "L"}]
    r = create(client, shop, items=two_sizes)
    assert r.status_code == 409 and "Only 3 left" in r.json()["detail"]
    session.query(Product).update({"stock_quantity": 0})
    session.commit()
    assert "out of stock" in create(client, shop).json()["detail"]


def test_unauthenticated_and_foreign_address_are_rejected(client, session, shop, fake_rzp):
    assert client.post("/api/orders/create", json={"address_id": 1, "items": [{"product_id": "P1", "quantity": 1}]}).status_code == 401
    other = make_user(session, email="other@example.com")
    assert create(client, shop, address_id=make_address(session, other).id).status_code == 404


def test_retrying_checkout_reuses_the_open_order(client, session, shop, fake_rzp):
    first = create(client, shop).json()["data"]
    second = create(client, shop).json()["data"]
    assert first["razorpay_order_id"] == second["razorpay_order_id"] and first["order_id"] == second["order_id"]
    assert session.query(Order).count() == 1 and len(fake_rzp.orders) == 1
    different = create(client, shop, items=[{"product_id": "P1", "quantity": 1, "selected_size": "M"}]).json()["data"]
    assert different["order_id"] != first["order_id"]


def test_abandoned_checkouts_expire(client, session, shop, fake_rzp):
    from datetime import datetime, timedelta, timezone
    first = create(client, shop).json()["data"]
    session.query(Order).update({"created_at": datetime.now(timezone.utc) - timedelta(hours=25)})
    session.commit()
    create(client, shop, items=[{"product_id": "P1", "quantity": 1, "selected_size": "M"}])
    session.expire_all()
    assert session.get(Order, first["order_id"]).status == "expired"
    assert session.query(Payment).filter_by(order_id=first["order_id"]).one().status == "expired"


# ----------------------------------------------------------------------------------- verification
def test_successful_verification_confirms_order_and_decrements_stock(client, session, shop, fake_rzp):
    session.query(Product).update({"stock_quantity": 10})
    session.commit()
    order = create(client, shop).json()["data"]
    fake_rzp.captured("pay_1", order["razorpay_order_id"], order["amount"])
    r = verify(client, shop, order)
    assert r.status_code == 200 and r.json()["data"]["verified"] is True and r.json()["data"]["status"] == "confirmed"
    session.expire_all()
    assert session.query(Order).one().status == "confirmed"
    payment = session.query(Payment).one()
    assert payment.status == "paid" and payment.razorpay_payment_id == "pay_1"
    assert session.query(Product).one().stock_quantity == 8


def test_verification_is_idempotent_and_rejects_a_different_payment_id(client, session, shop, fake_rzp):
    session.query(Product).update({"stock_quantity": 10})
    session.commit()
    order = create(client, shop).json()["data"]
    fake_rzp.captured("pay_1", order["razorpay_order_id"], order["amount"])
    assert verify(client, shop, order).status_code == 200
    assert verify(client, shop, order).status_code == 200                      # replay: success, no double effect
    assert verify(client, shop, order, payment_id="pay_2").status_code == 409
    session.expire_all()
    assert session.query(Product).one().stock_quantity == 8                     # decremented once


def test_bad_signature_is_rejected_and_order_stays_pending(client, session, shop, fake_rzp):
    order = create(client, shop).json()["data"]
    fake_rzp.captured("pay_1", order["razorpay_order_id"], order["amount"])
    r = verify(client, shop, order, signature="forged")
    assert r.status_code == 400 and r.json()["detail"] == "Payment verification failed"
    session.expire_all()
    assert session.query(Order).one().status == "pending_payment" and session.query(Payment).one().status == "created"


@pytest.mark.parametrize("field,detail", [
    ("amount", "Payment amount mismatch"),
    ("currency", "Payment currency mismatch"),
    ("order_id", "Payment order mismatch"),
])
def test_amount_currency_and_order_mismatch_are_rejected(client, session, shop, fake_rzp, field, detail):
    order = create(client, shop).json()["data"]
    payment = {"id": "pay_1", "status": "captured", "amount": order["amount"], "currency": "INR",
               "order_id": order["razorpay_order_id"]}
    payment[field] = {"amount": order["amount"] - 1, "currency": "USD", "order_id": "order_someone_else"}[field]
    fake_rzp.payments["pay_1"] = payment
    r = verify(client, shop, order)
    assert r.status_code == 400 and r.json()["detail"] == detail
    session.expire_all()
    assert session.query(Order).one().status == "pending_payment"


def test_request_for_a_different_razorpay_order_is_rejected(client, shop, fake_rzp):
    order = create(client, shop).json()["data"]
    fake_rzp.captured("pay_1", "order_other", order["amount"])
    assert verify(client, shop, order, rzp_order_id="order_other").status_code == 400


def test_uncaptured_payment_is_pending_not_confirmed(client, session, shop, fake_rzp):
    order = create(client, shop).json()["data"]
    fake_rzp.captured("pay_1", order["razorpay_order_id"], order["amount"], status="authorized")
    r = verify(client, shop, order)
    assert r.status_code == 409 and "confirm" in r.json()["detail"].lower()
    session.expire_all()
    assert session.query(Order).one().status == "pending_payment"


def test_provider_outage_during_fetch_is_a_clean_400(client, session, shop, fake_rzp):
    order = create(client, shop).json()["data"]        # no payment registered -> fake .fetch raises KeyError
    r = verify(client, shop, order, payment_id="pay_unknown")
    assert r.status_code == 400 and session.query(Order).one().status == "pending_payment"


def test_order_history_lists_own_orders_with_validation(client, session, shop, fake_rzp):
    order = create(client, shop).json()["data"]
    rows = client.get("/api/orders/my", headers=auth(shop["user"])).json()["data"]
    assert rows[0]["order_number"] == order["order_number"] and rows[0]["payment_status"] == "created"
    assert rows[0]["items"][0]["quantity"] == 2 and rows[0]["items_count"] == 2
    assert client.get("/api/orders/my?limit=0", headers=auth(shop["user"])).status_code == 422
    assert client.get("/api/orders/my?limit=101", headers=auth(shop["user"])).status_code == 422
    detail = client.get(f"/api/orders/{order['order_id']}", headers=auth(shop["user"])).json()["data"]
    assert detail["delivery"]["city"] == "Jaipur" and detail["payment"]["status"] == "created"
