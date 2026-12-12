"""Shared fixtures.

Everything here is isolated: an in-memory SQLite database per test, fake Razorpay, fake SMTP.
No real credentials or production data are ever used. Postgres-only features (pgvector, HNSW)
are covered by tests/integration, which are skipped unless TEST_DATABASE_URL is provided.
"""
import hashlib
import hmac
import json
import os
from datetime import datetime, timezone

# Must be set before `app` is imported (settings are read at import time).
os.environ["DATABASE_URL"] = "sqlite:///./test-dresssync.db"
os.environ["SECRET_KEY"] = "test-secret-key-at-least-thirty-two-characters-long"
for _name in ("RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "GEMINI_API_KEY"):
    os.environ[_name] = ""
os.environ["ENVIRONMENT"] = "test"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.jwt import create_access_token  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.address import Address  # noqa: E402
from app.models.cart_item import CartItem  # noqa: E402
from app.models.delivery_partner import DeliveryPartner  # noqa: E402
from app.models.email_auth import EmailVerificationChallenge, PasswordResetToken  # noqa: E402
from app.models.order import Order, OrderItem  # noqa: E402
from app.models.payment import Payment  # noqa: E402
from app.models.product import Product  # noqa: E402
from app.models.refresh_session import RefreshSession  # noqa: E402
from app.models.seller_profile import SellerProfile  # noqa: E402
from app.models.user import User  # noqa: E402
from app.models.wishlist_item import WishlistItem  # noqa: E402

# ProductEmbedding (pgvector) is intentionally absent: SQLite cannot create it.
TABLES = [
    User.__table__, RefreshSession.__table__, SellerProfile.__table__, DeliveryPartner.__table__,
    Product.__table__, Address.__table__, Order.__table__, OrderItem.__table__, Payment.__table__,
    CartItem.__table__, WishlistItem.__table__,
    EmailVerificationChallenge.__table__, PasswordResetToken.__table__,
]

PASSWORD = "password-123456"
WEBHOOK_SECRET = "whsec_test_only"


@pytest.fixture(autouse=True)
def _reset_rate_limiters():
    from app.api import auth as auth_api
    from app.api import products as products_api

    for limiter in (auth_api._ip_limiter, auth_api._login_limiter, auth_api._signup_limiter, products_api._ai_limiter):
        limiter.reset()
    yield


@pytest.fixture
def engine():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(eng, tables=TABLES)
    yield eng
    Base.metadata.drop_all(eng, tables=TABLES)
    eng.dispose()


@pytest.fixture
def session(engine):
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    db = factory()
    yield db
    db.close()


@pytest.fixture
def client(engine, session, monkeypatch):
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    # Background tasks / webhooks open their own sessions: point them at the test database.
    monkeypatch.setattr("app.api.webhooks.SessionLocal", factory)
    monkeypatch.setattr("app.api.orders.SessionLocal", factory)
    # Never load the embedding model / hit the network from background tasks in tests.
    monkeypatch.setattr("app.api.seller._reindex", lambda product_id: None)
    app.dependency_overrides[get_db] = lambda: session
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def smtp_config(monkeypatch):
    for key, value in {
        "SMTP_HOST": "smtp.example.test", "SMTP_PORT": "587", "SMTP_USERNAME": "sender@example.test",
        "SMTP_PASSWORD": "test-only-password", "SMTP_FROM_EMAIL": "sender@example.test",
        "FRONTEND_URL": "http://localhost:3000",
    }.items():
        monkeypatch.setenv(key, value)


# ----------------------------------------------------------------------------- data helpers

def now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def make_user(session, role="customer", email=None, verified=True, active=True, **kw):
    user = User(
        name=f"{role} user", email=email or f"{role}@example.com",
        password_hash=hash_password(PASSWORD), role=role, is_active=active,
        email_verified_at=now_naive() if verified and role == "customer" else None, **kw,
    )
    session.add(user)
    session.commit()
    return user


def make_seller(session, email="seller@example.com", status="approved", store="Test Store"):
    user = make_user(session, "seller", email)
    session.add(SellerProfile(user_id=user.id, store_name=store, status=status))
    session.commit()
    return user


def auth(user):
    token = create_access_token({"user_id": user.id})
    return {"Authorization": f"Bearer {token}"}


def make_product(session, pid="P1", **kw):
    data = dict(
        product_id=pid, sku=pid, name="Men's Shirt", category="Shirts", subcategory="Shirts",
        description="A very nice shirt", price=999, colors=["Blue"], available_sizes=["M", "L"],
        occasions=[], is_demo=False, is_active=True, audience="men",
    )
    data.update(kw)
    product = Product(**data)
    session.add(product)
    session.commit()
    return product


def make_address(session, user, **kw):
    data = dict(
        user_id=user.id, label="Home", recipient_name="A Buyer", phone="9876543210",
        address_line1="1 Road", city="Jaipur", state="Rajasthan", postal_code="302001",
        country="India", is_default=True,
    )
    data.update(kw)
    address = Address(**data)
    session.add(address)
    session.commit()
    return address


# ----------------------------------------------------------------------------- Razorpay fake

class FakeRazorpay:
    """Stands in for razorpay.Client. Nothing here talks to the network."""

    VALID_SIGNATURE = "valid-signature"

    def __init__(self):
        self.orders = []
        self.payments = {}          # payment_id -> dict returned by payment.fetch
        self.order = self._Order(self)
        self.utility = self._Utility()
        self.payment = self._Payment(self)

    class _Order:
        def __init__(self, outer):
            self.outer = outer

        def create(self, data):
            rid = f"order_test_{len(self.outer.orders) + 1}"
            self.outer.orders.append({"id": rid, **data})
            return {"id": rid}

    class _Utility:
        def verify_payment_signature(self, params):
            if params.get("razorpay_signature") != FakeRazorpay.VALID_SIGNATURE:
                raise Exception("signature mismatch")

    class _Payment:
        def __init__(self, outer):
            self.outer = outer

        def fetch(self, payment_id):
            return self.outer.payments[payment_id]

    def captured(self, payment_id, rzp_order_id, amount, currency="INR", status="captured"):
        self.payments[payment_id] = {
            "id": payment_id, "order_id": rzp_order_id, "amount": amount, "currency": currency, "status": status,
        }


@pytest.fixture
def fake_rzp(monkeypatch):
    fake = FakeRazorpay()
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_dummy")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "dummy-secret")
    monkeypatch.setattr("app.api.orders.get_razorpay_client", lambda: fake)
    return fake


def sign_webhook(body: bytes, secret: str = WEBHOOK_SECRET) -> dict:
    return {"X-Razorpay-Signature": hmac.new(secret.encode(), body, hashlib.sha256).hexdigest(),
            "Content-Type": "application/json"}


def webhook_body(event: str, rzp_order_id: str, payment_id: str, amount: int, currency="INR") -> bytes:
    return json.dumps({
        "event": event,
        "payload": {"payment": {"entity": {
            "id": payment_id, "order_id": rzp_order_id, "amount": amount, "currency": currency,
            "status": "captured" if event != "payment.failed" else "failed",
        }}},
    }).encode()


def make_order(session, user, product, quantity=1, status="confirmed", payment_status="paid", rzp_order_id=None):
    """Insert an order (+ item + payment) directly, bypassing the API."""
    address = make_address(session, user, is_default=False)
    unit = float(product.price)
    order = Order(
        order_number=f"DS-T{(session.query(Order).count() + 1):05d}", user_id=user.id, address_id=address.id,
        recipient_name="A Buyer", phone="9876543210", address_line1="1 Road", city="Jaipur", state="Rajasthan",
        postal_code="302001", country="India", subtotal=unit * quantity, shipping_amount=0,
        total_amount=unit * quantity, currency="INR", status=status,
    )
    session.add(order)
    session.flush()
    session.add(OrderItem(
        order_id=order.id, product_id=product.product_id, product_name=product.name, sku=product.sku,
        quantity=quantity, selected_size="M", selected_color="Blue", unit_price=unit, line_total=unit * quantity))
    session.add(Payment(
        order_id=order.id, provider="razorpay", razorpay_order_id=rzp_order_id or f"order_seed_{order.id}",
        amount_paise=int(unit * quantity * 100), currency="INR", status=payment_status))
    session.commit()
    return order
