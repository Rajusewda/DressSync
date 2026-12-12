"""Authentication & session API tests (SQLite, no external services)."""
from datetime import timedelta

from app.models.refresh_session import RefreshSession
from conftest import PASSWORD, auth, make_seller, make_user, now_naive


def login(client, email, password=PASSWORD, path="/api/auth/login"):
    return client.post(path, json={"email": email, "password": password})


def test_login_success_returns_tokens_and_safe_user_payload(client, session):
    make_user(session, email="a@example.com")
    r = login(client, "A@Example.com")                      # case-insensitive email
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["token_type"] == "bearer" and data["user"]["role"] == "customer"
    assert "password" not in str(data).lower() and "hash" not in str(data).lower()
    assert set(data["user"]) == {"id", "name", "email", "role"}


def test_wrong_password_and_unknown_email_look_identical(client, session):
    make_user(session, email="a@example.com")
    wrong = login(client, "a@example.com", "wrong-password-1")
    unknown = login(client, "nobody@example.com")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json()["detail"] == unknown.json()["detail"] == "Invalid email or password"


def test_unverified_customer_cannot_login(client, session):
    make_user(session, email="u@example.com", verified=False, active=False)
    r = login(client, "u@example.com")
    assert r.status_code == 401 and r.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"


def test_disabled_account_cannot_login(client, session):
    make_user(session, email="d@example.com", active=False)
    r = login(client, "d@example.com")
    assert r.status_code == 401 and r.json()["error"]["code"] == "ACCOUNT_DISABLED"


def test_portal_separation_and_seller_approval(client, session):
    make_user(session, email="c@example.com")
    make_seller(session, email="ok@example.com")
    make_seller(session, email="pending@example.com", status="pending")
    assert login(client, "c@example.com", path="/api/auth/seller/login").json()["error"]["code"] == "PORTAL_ACCESS_DENIED"
    assert login(client, "ok@example.com", path="/api/auth/seller/login").status_code == 200
    r = login(client, "pending@example.com", path="/api/auth/seller/login")
    assert r.status_code == 401 and r.json()["error"]["code"] == "SELLER_NOT_APPROVED"
    # a seller cannot use the customer portal either
    assert login(client, "ok@example.com").status_code == 401


def test_admin_login_only_for_admins(client, session):
    make_user(session, "admin", "root@example.com")
    make_user(session, email="c@example.com")
    assert login(client, "root@example.com", path="/api/auth/admin/login").status_code == 200
    assert login(client, "c@example.com", path="/api/auth/admin/login").status_code == 401


def test_protected_routes_reject_missing_garbage_and_wrong_type_tokens(client, session):
    user = make_user(session)
    assert client.get("/profile").status_code == 401
    assert client.get("/profile", headers={"Authorization": "Bearer not-a-jwt"}).status_code == 401
    refresh = login(client, user.email).json()["data"]["refresh_token"]
    assert client.get("/profile", headers={"Authorization": f"Bearer {refresh}"}).status_code == 401
    assert client.get("/profile", headers=auth(user)).status_code == 200


def test_deactivated_user_token_stops_working(client, session):
    user = make_user(session)
    headers = auth(user)
    assert client.get("/profile", headers=headers).status_code == 200
    user.is_active = False
    session.commit()
    assert client.get("/profile", headers=headers).status_code == 401


def test_refresh_rotates_and_old_token_cannot_be_replayed(client, session):
    user = make_user(session)
    first = login(client, user.email).json()["data"]["refresh_token"]
    r = client.post("/api/auth/refresh", json={"refresh_token": first})
    assert r.status_code == 200
    second = r.json()["data"]["refresh_token"]
    assert second != first
    replay = client.post("/api/auth/refresh", json={"refresh_token": first})
    assert replay.status_code == 401 and replay.json()["error"]["code"] == "REFRESH_SESSION_INVALID"
    assert client.post("/api/auth/refresh", json={"refresh_token": second}).status_code == 200


def test_refresh_rejects_garbage_access_tokens_and_expired_sessions(client, session):
    user = make_user(session)
    assert client.post("/api/auth/refresh", json={"refresh_token": "garbage"}).status_code == 401
    data = login(client, user.email).json()["data"]
    assert client.post("/api/auth/refresh", json={"refresh_token": data["access_token"]}).status_code == 401
    row = session.query(RefreshSession).one()
    row.expires_at = now_naive() - timedelta(seconds=1)
    session.commit()
    r = client.post("/api/auth/refresh", json={"refresh_token": data["refresh_token"]})
    assert r.status_code == 401 and r.json()["error"]["code"] == "REFRESH_SESSION_EXPIRED"


def test_refresh_is_blocked_after_seller_suspension(client, session):
    seller = make_seller(session)
    refresh = login(client, seller.email, path="/api/auth/seller/login").json()["data"]["refresh_token"]
    from app.models.seller_profile import SellerProfile
    session.query(SellerProfile).update({"status": "suspended"})
    session.commit()
    assert client.post("/api/auth/refresh", json={"refresh_token": refresh}).status_code == 401


def test_logout_revokes_the_session(client, session):
    user = make_user(session)
    refresh = login(client, user.email).json()["data"]["refresh_token"]
    assert client.post("/api/auth/logout", json={"refresh_token": refresh}).status_code == 200
    assert client.post("/api/auth/refresh", json={"refresh_token": refresh}).status_code == 401
    assert client.post("/api/auth/logout", json={"refresh_token": refresh}).status_code == 401


def test_login_prunes_long_dead_sessions_only(client, session):
    user = make_user(session)
    old = RefreshSession(user_id=user.id, token_hash="old-dead", expires_at=now_naive() - timedelta(days=40),
                         revoked_at=now_naive() - timedelta(days=30))
    recent_revoked = RefreshSession(user_id=user.id, token_hash="recent-revoked",
                                    expires_at=now_naive() + timedelta(days=20), revoked_at=now_naive() - timedelta(days=1))
    session.add_all([old, recent_revoked])
    session.commit()
    login(client, user.email)
    hashes = {s.token_hash for s in session.query(RefreshSession).all()}
    assert "old-dead" not in hashes and "recent-revoked" in hashes and len(hashes) == 2


def test_login_is_rate_limited_per_ip_and_email(client, session):
    make_user(session, email="victim@example.com")
    codes = [login(client, "victim@example.com", "wrong-password-1").status_code for _ in range(11)]
    assert codes[:10] == [401] * 10 and codes[10] == 429
    blocked = login(client, "victim@example.com", "wrong-password-1")
    assert blocked.status_code == 429 and int(blocked.headers["Retry-After"]) >= 1
    # a different account from the same address is not locked out by the first bucket
    make_user(session, email="other@example.com")
    assert login(client, "other@example.com").status_code == 200


def test_spoofed_forwarded_for_does_not_bypass_the_limit(client, session, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", True)
    monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", 1)
    make_user(session, email="victim@example.com")
    statuses = [
        client.post("/api/auth/login", json={"email": "victim@example.com", "password": "wrong-password-1"},
                    headers={"X-Forwarded-For": f"6.6.6.{i}, 203.0.113.9"}).status_code
        for i in range(11)
    ]
    assert statuses[-1] == 429


def test_users_listing_endpoint_does_not_exist(client):
    assert client.get("/users").status_code in (404, 405)
    assert client.post("/users", json={}).status_code == 410


def test_unhandled_errors_are_json_without_internals(client, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app

    def boom(*a, **k):
        raise RuntimeError("secret-internal-detail")

    monkeypatch.setattr("app.api.auth.login_user", boom)
    safe = TestClient(app, raise_server_exceptions=False)
    r = safe.post("/api/auth/login", json={"email": "a@example.com", "password": "x"})
    assert r.status_code == 500 and r.json()["detail"] == "Internal server error"
    assert "secret-internal-detail" not in r.text
