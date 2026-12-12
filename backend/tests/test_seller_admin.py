"""Seller product management (ownership, validation, inventory) and admin approval workflows."""
import pytest

from app.models.delivery_partner import DeliveryPartner
from app.models.product import Product
from app.models.refresh_session import RefreshSession
from app.models.seller_profile import SellerProfile
from conftest import auth, make_order, make_product, make_seller, make_user, now_naive

BODY = {"name": "Linen Shirt", "description": "Breathable linen shirt for men", "category": "Shirts",
        "price": 1499, "available_sizes": ["M", "L"], "colors": ["White"], "stock_quantity": 5}


def create(client, seller, **overrides):
    return client.post("/api/seller/products", headers=auth(seller), json={**BODY, **overrides})


# ------------------------------------------------------------------------------------ seller
def test_create_update_deactivate_restore_lifecycle(client, session):
    seller = make_seller(session)
    r = create(client, seller)
    assert r.status_code == 201
    data = r.json()["data"]
    pid = data["product_id"]
    assert pid.startswith("DS-") and data["audience"] == "men" and data["is_active"] is True
    assert session.query(Product).one().seller_id == seller.id and session.query(Product).one().is_demo is False

    assert client.get(f"/api/v1/products/{pid}").status_code == 200                      # public
    updated = client.put(f"/api/seller/products/{pid}", headers=auth(seller), json={**BODY, "price": 1799, "stock_quantity": 0})
    assert updated.json()["data"]["price"] == 1799.0 and updated.json()["data"]["in_stock"] is False

    assert client.delete(f"/api/seller/products/{pid}", headers=auth(seller)).json()["data"]["is_active"] is False
    assert client.get(f"/api/v1/products/{pid}").status_code == 404                       # hidden from customers
    assert client.get("/api/seller/products?include_inactive=false", headers=auth(seller)).json()["data"]["total"] == 0
    assert client.get("/api/seller/products", headers=auth(seller)).json()["data"]["total"] == 1   # still manageable
    client.put(f"/api/seller/products/{pid}", headers=auth(seller), json={**BODY, "is_active": True})
    assert client.get(f"/api/v1/products/{pid}").status_code == 200


@pytest.mark.parametrize("override", [
    {"price": 0}, {"price": -5}, {"price": 1_000_001}, {"name": "x"}, {"description": "too short"},
    {"stock_quantity": -1}, {"image_url": "javascript:alert(1)"}, {"image_url": "ftp://example.com/a.png"},
    {"colors": [f"c{i}" for i in range(21)]}, {"category": ""}, {"audience": "robots"},
])
def test_invalid_product_input_is_rejected(client, session, override):
    assert create(client, make_seller(session), **override).status_code == 422
    assert session.query(Product).count() == 0


def test_stock_is_optional_and_untracked_products_are_always_purchasable(client, session):
    seller = make_seller(session)
    body = {k: v for k, v in BODY.items() if k != "stock_quantity"}
    data = client.post("/api/seller/products", headers=auth(seller), json=body).json()["data"]
    assert data["stock_quantity"] is None and data["in_stock"] is True


def test_seller_listing_search_and_pagination_only_covers_own_products(client, session):
    mine, other = make_seller(session, "mine@example.com"), make_seller(session, "other@example.com")
    for i in range(3):
        create(client, mine, name=f"Shirt number {i}")
    create(client, other, name="Other seller shirt")
    page = client.get("/api/seller/products?page_size=2", headers=auth(mine)).json()["data"]
    assert page["total"] == 3 and page["total_pages"] == 2 and len(page["items"]) == 2
    found = client.get("/api/seller/products?search=number 1", headers=auth(mine)).json()["data"]
    assert found["total"] == 1 and found["items"][0]["name"] == "Shirt number 1"
    assert client.get("/api/seller/products?page_size=101", headers=auth(mine)).status_code == 422


def test_dashboard_reports_inventory_and_revenue(client, session):
    seller, customer = make_seller(session), make_user(session)
    low = make_product(session, "LOW", seller_id=seller.id, stock_quantity=2)
    make_product(session, "OUT", seller_id=seller.id, stock_quantity=0)
    make_product(session, "OK", seller_id=seller.id, stock_quantity=50)
    make_order(session, customer, low, quantity=2)
    make_order(session, customer, low, quantity=1, status="pending_payment", payment_status="created")   # unpaid: excluded
    data = client.get("/api/seller/dashboard", headers=auth(seller)).json()["data"]
    assert data["products"] == {"total": 3, "active": 3, "low_stock": 1, "out_of_stock": 1}
    assert data["sales"] == {"orders": 1, "units_sold": 2, "revenue": 1998.0}


# ------------------------------------------------------------------------------------ admin
def test_admin_approves_rejects_and_suspends_sellers(client, session):
    admin = make_user(session, "admin", "root@example.com")
    seller = make_seller(session, status="pending")
    profile = session.query(SellerProfile).one()
    url = f"/api/admin/sellers/{profile.id}/status"
    assert client.get("/api/admin/sellers?status=pending", headers=auth(admin)).json()["data"][0]["store_name"] == "Test Store"
    assert client.post(url, json={"status": "approved"}, headers=auth(admin)).status_code == 200
    session.refresh(profile)
    assert profile.status == "approved"
    assert client.get("/api/seller/dashboard", headers=auth(seller)).status_code == 200

    product = make_product(session, "SP", seller_id=seller.id)
    session.add(RefreshSession(user_id=seller.id, token_hash="live", expires_at=now_naive().replace(year=2099)))
    session.commit()
    assert client.post(url, json={"status": "suspended", "reason": "policy"}, headers=auth(admin)).status_code == 200
    session.expire_all()
    assert session.get(SellerProfile, profile.id).status == "suspended"
    assert session.query(Product).filter_by(product_id="SP").one().is_active is False          # listings hidden
    assert session.query(RefreshSession).filter_by(token_hash="live").one().revoked_at is not None
    assert client.get("/api/seller/dashboard", headers=auth(seller)).status_code == 403         # access cut immediately


@pytest.mark.parametrize("payload,status", [({"status": "banana"}, 422), ({}, 422), ({"status": "approved", "reason": "x" * 501}, 422)])
def test_admin_status_validation(client, session, payload, status):
    admin = make_user(session, "admin", "root@example.com")
    make_seller(session, status="pending")
    pid = session.query(SellerProfile).one().id
    assert client.post(f"/api/admin/sellers/{pid}/status", json=payload, headers=auth(admin)).status_code == status


def test_admin_unknown_ids_and_bad_filters(client, session):
    admin = make_user(session, "admin", "root@example.com")
    assert client.post("/api/admin/sellers/999/status", json={"status": "approved"}, headers=auth(admin)).status_code == 404
    assert client.post("/api/admin/delivery-partners/999/status", json={"status": "approved"}, headers=auth(admin)).status_code == 404
    assert client.get("/api/admin/sellers?status=nonsense", headers=auth(admin)).status_code == 422


def test_admin_manages_delivery_partners_and_sees_stats(client, session):
    admin = make_user(session, "admin", "root@example.com")
    courier = make_user(session, "delivery", "rider@example.com")
    session.add(DeliveryPartner(user_id=courier.id, phone="9999999999", status="pending"))
    session.commit()
    partner = session.query(DeliveryPartner).one()
    listed = client.get("/api/admin/delivery-partners?status=pending", headers=auth(admin)).json()["data"]
    assert listed[0]["email"] == "rider@example.com"
    assert client.post(f"/api/admin/delivery-partners/{partner.id}/status", json={"status": "approved"}, headers=auth(admin)).status_code == 200
    stats = client.get("/api/admin/stats", headers=auth(admin)).json()["data"]
    assert stats["delivery_partners"] == {"pending": 0, "approved": 1} and stats["customers"] == 0
