"""Registration / OTP security (service level, SQLite, fake SMTP)."""
from datetime import timedelta

import pytest

from app.core.security import verify_password
from app.models.email_auth import EmailVerificationChallenge
from app.models.user import User
from app.schemas.auth import CustomerRegisterRequest
from app.services import email_auth_service as svc
from app.services import email_service


@pytest.fixture
def outbox(monkeypatch, smtp_config):
    sent = []
    monkeypatch.setattr(email_service, "send_verification_email", lambda email, otp: sent.append((email, otp)))
    return sent


def reg(password="first-password-1", name="Real Owner", phone="9876543210"):
    return CustomerRegisterRequest(name=name, email="owner@example.com", phone=phone, password=password)


def test_reregistration_during_a_live_code_cannot_replace_credentials(session, outbox):
    """Account-takeover regression: an attacker re-registering the owner's address mid sign-up."""
    svc.register_customer(reg(), session)
    challenge = session.query(EmailVerificationChallenge).one()
    challenge.last_sent_at = svc.utcnow() - svc.OTP_RESEND_COOLDOWN - timedelta(seconds=1)   # cooldown over
    session.commit()

    result = svc.register_customer(reg("attacker-password-9", "Mallory", "9123456789"), session)

    user = session.query(User).one()
    assert verify_password("first-password-1", user.password_hash)
    assert not verify_password("attacker-password-9", user.password_hash)
    assert user.name == "Real Owner" and user.phone == "9876543210"
    assert "first attempt" in result["message"]

    # the owner verifies with the newest e-mailed code and the account carries HIS password
    svc.verify_email("owner@example.com", outbox[-1][1], session)
    assert verify_password("first-password-1", session.query(User).one().password_hash)


def test_reregistration_during_cooldown_also_keeps_credentials(session, outbox):
    svc.register_customer(reg(), session)
    svc.register_customer(reg("attacker-password-9", "Mallory"), session)
    assert verify_password("first-password-1", session.query(User).one().password_hash)
    assert len(outbox) == 1                                              # no second e-mail inside the cooldown


def test_reregistration_after_the_code_expired_replaces_stale_credentials(session, outbox):
    svc.register_customer(reg("stale-password-1"), session)
    challenge = session.query(EmailVerificationChallenge).one()
    challenge.expires_at = svc.utcnow() - timedelta(seconds=1)
    challenge.last_sent_at = svc.utcnow() - svc.OTP_RESEND_COOLDOWN - timedelta(seconds=1)
    session.commit()

    svc.register_customer(reg("fresh-password-2", "New Name", "9123456789"), session)

    user = session.query(User).one()
    assert verify_password("fresh-password-2", user.password_hash)
    assert user.name == "New Name" and user.phone == "9123456789"
    assert len(outbox) == 2


def test_verified_account_cannot_be_overwritten_by_registration(session, outbox):
    svc.register_customer(reg(), session)
    svc.verify_email("owner@example.com", outbox[0][1], session)
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as err:
        svc.register_customer(reg("attacker-password-9"), session)
    assert err.value.status_code == 409
    assert verify_password("first-password-1", session.query(User).one().password_hash)
