"""Authorization matrix and cross-account (IDOR) checks."""
import pytest

from conftest import auth, make_address, make_order, make_product, make_seller, make_user

ADDRESS = {"label": "Home", "recipient_name": "A", "phone": "9876543210", "address_line1": "1 Road",
           "city": "Jaipur", "state": "Rajasthan", "postal_code": "302001", "country": "India", "is_default": False}


@pytest.mark.parametrize("method,path", [
    ("get", "/api/admin/stats"), ("get", "/api/admin/sellers"), ("get", "/api/admin/delivery-partners"),
    ("get", "/api/seller/dashboard"), ("get", "/api/seller/products"), ("get", "/api/seller/orders"),
    ("get", "/api/cart"), ("get", "/api/wishlist"), ("get", "/api/orders/my"), ("get", "/api/addresses/"),
    ("get", "/api/account/sessions"), ("get", "/profile"),
])
def test_every_protected_route_requires_authentication(client, method, path):
    assert getattr(client, method)(path).status_code == 401


@pytest.mark.parametrize("path", ["/api/admin/stats", "/api/admin/sellers", "/api/admin/delivery-partners"])
def test_admin_routes_reject_customers_and_sellers(client, session, path):
    assert client.get(path, headers=auth(make_user(session))).status_code == 403
    assert client.get(path, headers=auth(make_seller(session))).status_code == 403
    assert client.get(path, headers=auth(make_user(session, "admin", "root@example.com"))).status_code == 200


@pytest.mark.parametrize("path", ["/api/seller/dashboard", "/api/seller/products", "/api/seller/orders"])
def test_seller_routes_reject_customers_admins_and_unapproved_sellers(client, session, path):
    assert client.get(path, headers=auth(make_user(session))).status_code == 403
    assert client.get(path, headers=auth(make_user(session, "admin", "root@example.com"))).status_code == 403
    assert client.get(path, headers=auth(make_seller(session, "p@example.com", status="pending"))).status_code == 403
    assert client.get(path, headers=auth(make_seller(session, "ok@example.com"))).status_code == 200


@pytest.mark.parametrize("path", ["/api/cart", "/api/wishlist", "/api/orders/my", "/api/addresses/"])
def test_customer_routes_reject_sellers_and_admins(client, session, path):
    assert client.get(path, headers=auth(make_seller(session))).status_code == 403
    assert client.get(path, headers=auth(make_user(session, "admin", "root@example.com"))).status_code == 403


def test_customer_cannot_change_seller_status_or_create_products(client, session):
    customer = make_user(session)
    assert client.post("/api/admin/sellers/1/status", json={"status": "approved"}, headers=auth(customer)).status_code == 403
    body = {"name": "Hack", "description": "A long enough description", "category": "X", "price": 10}
    assert client.post("/api/seller/products", json=body, headers=auth(customer)).status_code == 403


def test_address_idor_other_customers_address_is_invisible(client, session):
    alice, bob = make_user(session, email="alice@example.com"), make_user(session, email="bob@example.com")
    address = make_address(session, alice)
    assert client.put(f"/api/addresses/{address.id}", json=ADDRESS, headers=auth(bob)).status_code == 404
    assert client.delete(f"/api/addresses/{address.id}", headers=auth(bob)).status_code == 404
    assert client.patch(f"/api/addresses/{address.id}/default", headers=auth(bob)).status_code == 404
    assert client.get("/api/addresses/", headers=auth(bob)).json()["data"] == []
    assert len(client.get("/api/addresses/", headers=auth(alice)).json()["data"]) == 1


def test_order_idor_other_customers_order_is_invisible(client, session, fake_rzp):
    alice, bob = make_user(session, email="alice@example.com"), make_user(session, email="bob@example.com")
    order = make_order(session, alice, make_product(session), status="pending_payment", payment_status="created",
                       rzp_order_id="order_alice")
    assert client.get(f"/api/orders/{order.id}", headers=auth(alice)).status_code == 200
    assert client.get(f"/api/orders/{order.id}", headers=auth(bob)).status_code == 404
    assert client.get("/api/orders/my", headers=auth(bob)).json()["data"] == []
    r = client.post("/api/orders/verify-payment", headers=auth(bob), json={
        "order_id": order.id, "razorpay_order_id": "order_alice", "razorpay_payment_id": "pay_x",
        "razorpay_signature": "valid-signature"})
    assert r.status_code == 404


def test_order_creation_with_another_customers_address_is_rejected(client, session, fake_rzp):
    alice, bob = make_user(session, email="alice@example.com"), make_user(session, email="bob@example.com")
    address = make_address(session, alice)
    make_product(session)
    r = client.post("/api/orders/create", headers=auth(bob),
                    json={"address_id": address.id, "items": [{"product_id": "P1", "quantity": 1}]})
    assert r.status_code == 404 and not fake_rzp.orders


def test_session_idor_cannot_revoke_someone_elses_session(client, session):
    from app.models.refresh_session import RefreshSession
    from conftest import now_naive
    from datetime import timedelta
    alice, bob = make_user(session, email="alice@example.com"), make_user(session, email="bob@example.com")
    row = RefreshSession(user_id=alice.id, token_hash="h", expires_at=now_naive() + timedelta(days=1))
    session.add(row)
    session.commit()
    assert client.delete(f"/api/account/sessions/{row.id}", headers=auth(bob)).status_code == 404
    assert client.get("/api/account/sessions", headers=auth(bob)).json()["data"] == []


def test_cart_and_wishlist_are_per_customer(client, session):
    alice, bob = make_user(session, email="alice@example.com"), make_user(session, email="bob@example.com")
    make_product(session)
    client.put("/api/cart", headers=auth(alice), json={"items": [{"product_id": "P1", "quantity": 2}]})
    client.put("/api/wishlist", headers=auth(alice), json={"product_ids": ["P1"]})
    assert client.get("/api/cart", headers=auth(bob)).json()["data"]["items"] == []
    assert client.get("/api/wishlist", headers=auth(bob)).json()["data"]["items"] == []
    assert len(client.get("/api/cart", headers=auth(alice)).json()["data"]["items"]) == 1


def test_seller_cannot_read_edit_or_delete_another_sellers_product(client, session):
    owner, intruder = make_seller(session, "owner@example.com"), make_seller(session, "intruder@example.com")
    product = make_product(session, "OWN1", seller_id=owner.id)
    body = {"name": "Stolen", "description": "A long enough description", "category": "X", "price": 10}
    for method, kwargs in (("get", {}), ("put", {"json": body}), ("delete", {})):
        r = getattr(client, method)(f"/api/seller/products/{product.product_id}", headers=auth(intruder), **kwargs)
        assert r.status_code == 404, method
    assert client.get("/api/seller/products", headers=auth(intruder)).json()["data"]["total"] == 0


def test_seller_orders_only_show_own_products_and_no_customer_contact_details(client, session):
    s1, s2 = make_seller(session, "s1@example.com"), make_seller(session, "s2@example.com")
    customer = make_user(session)
    p1, p2 = make_product(session, "S1P", seller_id=s1.id), make_product(session, "S2P", seller_id=s2.id)
    make_order(session, customer, p1)
    make_order(session, customer, p2)
    items = client.get("/api/seller/orders", headers=auth(s1)).json()["data"]["items"]
    assert [i["product_id"] for i in items] == ["S1P"]
    assert not ({"phone", "recipient_name", "address_line1", "email"} & set(items[0]))
