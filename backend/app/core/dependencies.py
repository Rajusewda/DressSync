from dataclasses import dataclass

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.jwt import verify_access_token
from app.db.session import get_db
from app.models.seller_profile import SellerProfile
from app.models.user import User

security = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise HTTPException(status_code=401, detail="Authentication required")

    try:
        payload = verify_access_token(credentials.credentials)
        user_id = payload.get("user_id")
        if not user_id:
            raise ValueError("missing user_id")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user = db.query(User).filter(User.id == user_id).first()

    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")

    return user


def get_current_customer(user: User = Depends(get_current_user)) -> User:
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Customer account required")
    return user


def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required")
    return user


@dataclass
class SellerContext:
    user: User
    profile: SellerProfile


def get_current_seller(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SellerContext:
    """Seller who is currently *approved* (re-checked on every request)."""
    if user.role != "seller":
        raise HTTPException(status_code=403, detail="Seller account required")

    profile = db.query(SellerProfile).filter(SellerProfile.user_id == user.id).first()
    if not profile or profile.status != "approved":
        raise HTTPException(status_code=403, detail="Seller account is not approved")

    return SellerContext(user=user, profile=profile)
