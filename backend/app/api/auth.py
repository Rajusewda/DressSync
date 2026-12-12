from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import RateLimiter, resolve_client_ip
from app.core.security import hash_password
from app.db.session import get_db
from app.exceptions.exceptions import ConflictException, TooManyRequestsException
from app.models.delivery_partner import DeliveryPartner
from app.models.seller_profile import SellerProfile
from app.models.user import User
from app.schemas.auth import (
    CustomerRegisterRequest,
    DeliveryRegisterRequest,
    EmailOTPRequest,
    EmailRequest,
    LoginRequest,
    PasswordResetRequest,
    RefreshRequest,
    SellerRegisterRequest,
)
from app.schemas.common import APIResponse
from app.services.auth_service import (
    login_user,
    logout_user,
    refresh_user_token,
)
from app.services.email_auth_service import (
    register_customer,
    request_password_reset,
    resend_verification,
    reset_password,
    verify_email,
)

router = APIRouter()

# Brute-force / abuse protection (per API process; see core/rate_limit.py).
_ip_limiter = RateLimiter(limit=40, window_seconds=300)
_login_limiter = RateLimiter(limit=10, window_seconds=900)
_signup_limiter = RateLimiter(limit=10, window_seconds=3600)


def client_ip(request: Request) -> str:
    return resolve_client_ip(
        request.headers.get("x-forwarded-for"),
        request.client.host if request.client else None,
        settings.TRUST_PROXY_HEADERS,
        settings.TRUSTED_PROXY_HOPS,
    )


def _enforce(limiter: RateLimiter, key: str) -> None:
    retry_after = limiter.check(key)
    if retry_after:
        raise TooManyRequestsException(retry_after)


def throttle_auth(request: Request) -> None:
    _enforce(_ip_limiter, client_ip(request))


def _throttle_login(request: Request, email: str) -> None:
    ip = client_ip(request)
    _enforce(_ip_limiter, ip)
    _enforce(_login_limiter, f"{ip}|{email.strip().lower()}")


def _throttle_signup(request: Request) -> None:
    ip = client_ip(request)
    _enforce(_ip_limiter, ip)
    _enforce(_signup_limiter, ip)


def create_pending_user(name, email, password, db):
    email = str(email).strip().lower()

    if db.query(User).filter(User.email == email).first():
        raise ConflictException("EMAIL_EXISTS", "Email is already registered")

    user = User(
        name=name.strip(),
        email=email,
        password_hash=hash_password(password),
        role="customer",  # Overridden by each registration endpoint
    )
    db.add(user)
    db.flush()
    return user


@router.post("/seller/register")
def register_seller(
    request: SellerRegisterRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _throttle_signup(http_request)
    try:
        user = create_pending_user(request.name, request.email, request.password, db)
        user.role = "seller"

        profile = SellerProfile(
            user_id=user.id,
            store_name=request.store_name.strip(),
            status="pending",
        )
        db.add(profile)
        db.commit()
        db.refresh(user)

        return APIResponse(data={
            "message": "Seller application submitted. Approval is pending.",
            "user_id": user.id,
            "email": user.email,
            "role": user.role,
            "status": "pending",
        })
    except Exception:
        db.rollback()
        raise


@router.post("/delivery/register")
def register_delivery_partner(
    request: DeliveryRegisterRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _throttle_signup(http_request)
    try:
        user = create_pending_user(request.name, request.email, request.password, db)
        user.role = "delivery"

        partner = DeliveryPartner(
            user_id=user.id,
            phone=request.phone.strip(),
            status="pending",
        )
        db.add(partner)
        db.commit()
        db.refresh(user)

        return APIResponse(data={
            "message": "Delivery application submitted. Approval is pending.",
            "user_id": user.id,
            "email": user.email,
            "role": user.role,
            "status": "pending",
        })
    except Exception:
        db.rollback()
        raise


@router.post("/register")
def register_customer_account(
    request: CustomerRegisterRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _throttle_signup(http_request)
    return APIResponse(data=register_customer(request, db))


@router.post("/verify-email")
def verify_customer_email(
    request: EmailOTPRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    throttle_auth(http_request)
    return APIResponse(data=verify_email(str(request.email), request.otp, db))


@router.post("/resend-verification")
def resend_customer_verification(
    request: EmailRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    throttle_auth(http_request)
    return APIResponse(data=resend_verification(str(request.email), db))


@router.post("/forgot-password")
def forgot_customer_password(
    request: EmailRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    throttle_auth(http_request)
    return APIResponse(data=request_password_reset(str(request.email), db))


@router.post("/reset-password")
def reset_customer_password(
    request: PasswordResetRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    throttle_auth(http_request)
    return APIResponse(data=reset_password(request.token, request.password, db))


@router.post("/login")
def customer_login(
    request: LoginRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _throttle_login(http_request, request.email)
    return APIResponse(data=login_user(request, db))


@router.post("/seller/login")
def seller_login(
    request: LoginRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _throttle_login(http_request, request.email)
    return APIResponse(data=login_user(request, db, allowed_roles=("seller",)))


@router.post("/delivery/login")
def delivery_login(
    request: LoginRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _throttle_login(http_request, request.email)
    return APIResponse(data=login_user(request, db, allowed_roles=("delivery",)))


@router.post("/admin/login")
def admin_login(
    request: LoginRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    _throttle_login(http_request, request.email)
    return APIResponse(data=login_user(request, db, allowed_roles=("admin",)))


@router.post("/refresh")
def refresh_token(
    request: RefreshRequest,
    http_request: Request,
    db: Session = Depends(get_db),
):
    throttle_auth(http_request)
    return APIResponse(data=refresh_user_token(request, db))


@router.post("/logout")
def logout(
    request: RefreshRequest,
    db: Session = Depends(get_db),
):
    return APIResponse(data=logout_user(request, db))
