"""Pure-Python unit tests: no database, no network, no FastAPI app."""
import hashlib
import hmac
import time
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.core.jwt import (
    ALGORITHM, create_access_token, create_refresh_token, verify_access_token, verify_refresh_token,
)
from app.core.rate_limit import RateLimiter, resolve_client_ip
from app.core.config import settings
from app.services.audience import infer_audience
from app.services.razorpay_utils import verify_webhook_signature


# ---- JWT ------------------------------------------------------------------------------------
def test_refresh_tokens_are_unique_even_when_issued_together():
    assert len({create_refresh_token({"user_id": 1}) for _ in range(25)}) == 25


def test_access_token_round_trip_and_type_confusion():
    access = create_access_token({"user_id": 7})
    refresh = create_refresh_token({"user_id": 7})
    assert verify_access_token(access)["user_id"] == 7
    with pytest.raises(jwt.InvalidTokenError):
        verify_access_token(refresh)          # a refresh token is never an access token
    with pytest.raises(jwt.InvalidTokenError):
        verify_refresh_token(access)


def test_token_without_exp_is_rejected():
    forged = jwt.encode({"user_id": 1, "type": "access"}, settings.SECRET_KEY, algorithm=ALGORITHM)
    with pytest.raises(jwt.MissingRequiredClaimError):
        verify_access_token(forged)


def test_expired_and_wrongly_signed_tokens_are_rejected():
    expired = jwt.encode(
        {"user_id": 1, "type": "access", "exp": datetime.now(timezone.utc) - timedelta(seconds=5)},
        settings.SECRET_KEY, algorithm=ALGORITHM)
    with pytest.raises(jwt.ExpiredSignatureError):
        verify_access_token(expired)
    other_key = jwt.encode(
        {"user_id": 1, "type": "access", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        "x" * 40, algorithm=ALGORITHM)
    with pytest.raises(jwt.InvalidSignatureError):
        verify_access_token(other_key)


def test_alg_none_token_is_rejected():
    unsigned = jwt.encode({"user_id": 1, "type": "access", "exp": int(time.time()) + 300}, key=None, algorithm="none")
    with pytest.raises(jwt.InvalidTokenError):
        verify_access_token(unsigned)


# ---- rate limiting / client address ----------------------------------------------------------
def test_rate_limiter_blocks_then_recovers():
    limiter = RateLimiter(limit=3, window_seconds=60)
    assert [limiter.check("k", now=t) for t in (0, 1, 2)] == [0, 0, 0]
    assert limiter.check("k", now=3) > 0
    assert limiter.check("other", now=3) == 0
    assert limiter.check("k", now=61) == 0


def test_client_ip_ignores_forged_left_entries_behind_one_trusted_proxy():
    # attacker sends X-Forwarded-For: 6.6.6.6 ; our proxy appends the real peer 203.0.113.9
    assert resolve_client_ip("6.6.6.6, 203.0.113.9", "10.0.0.1", True, 1) == "203.0.113.9"


def test_client_ip_with_two_trusted_hops():
    assert resolve_client_ip("6.6.6.6, 203.0.113.9, 10.1.1.1", "10.0.0.1", True, 2) == "203.0.113.9"


def test_client_ip_ignores_header_when_proxy_not_trusted():
    assert resolve_client_ip("6.6.6.6", "198.51.100.4", False) == "198.51.100.4"
    assert resolve_client_ip(None, None, False) == "unknown"
    assert resolve_client_ip("", "198.51.100.4", True) == "198.51.100.4"


# ---- misc -----------------------------------------------------------------------------------
@pytest.mark.parametrize("text,expected", [
    ("Men's Classic Cotton Kurta", "men"), ("Women's Floral Summer Dress", "women"),
    ("Boys cotton shorts", "kids"), ("Ladieswear blouse", "women"),
    ("Unisex hoodie", "unisex"), ("Plain tee", None), ("Womenswear trouser", "women"),
])
def test_audience_inference(text, expected):
    assert infer_audience(text) == expected


def test_webhook_signature_primitive():
    body = b'{"event":"payment.captured"}'
    good = hmac.new(b"secret", body, hashlib.sha256).hexdigest()
    assert verify_webhook_signature(body, good, "secret")
    assert not verify_webhook_signature(body, good, "other")
    assert not verify_webhook_signature(body, good.upper(), "secret") or good == good.upper()
    assert not verify_webhook_signature(body + b" ", good, "secret")      # body tampering
    assert not verify_webhook_signature(body, "", "secret")
    assert not verify_webhook_signature(b"", good, "secret")
    assert not verify_webhook_signature(body, good, "")
