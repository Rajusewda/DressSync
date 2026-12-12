from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_admin
from app.db.session import get_db
from app.models.delivery_partner import DeliveryPartner
from app.models.order import Order
from app.models.product import Product
from app.models.refresh_session import RefreshSession
from app.models.seller_profile import SellerProfile
from app.models.user import User
from app.schemas.common import APIResponse
from app.schemas.seller import SellerStatusUpdate
from app.services import email_service

router = APIRouter()


def _revoke_sessions(db: Session, user_id: int) -> None:
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    db.query(RefreshSession).filter(
        RefreshSession.user_id == user_id, RefreshSession.revoked_at.is_(None)
    ).update({"revoked_at": now}, synchronize_session=False)


@router.get("/stats")
def stats(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    def count(model, *conds):
        q = db.query(func.count(model.id))
        for c in conds:
            q = q.filter(c)
        return int(q.scalar() or 0)

    return APIResponse(data={
        "customers": count(User, User.role == "customer"),
        "sellers": {
            "pending": count(SellerProfile, SellerProfile.status == "pending"),
            "approved": count(SellerProfile, SellerProfile.status == "approved"),
            "suspended": count(SellerProfile, SellerProfile.status.in_(["rejected", "suspended"])),
        },
        "delivery_partners": {
            "pending": count(DeliveryPartner, DeliveryPartner.status == "pending"),
            "approved": count(DeliveryPartner, DeliveryPartner.status == "approved"),
        },
        "products": {
            "active": count(Product, Product.is_active.is_(True)),
            "total": count(Product),
        },
        "orders": {
            "confirmed": count(Order, Order.status == "confirmed"),
            "pending_payment": count(Order, Order.status == "pending_payment"),
        },
    })


@router.get("/sellers")
def list_sellers(
    status: str | None = Query(default=None, pattern="^(pending|approved|rejected|suspended)$"),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    query = db.query(SellerProfile, User).join(User, User.id == SellerProfile.user_id)
    if status:
        query = query.filter(SellerProfile.status == status)
    rows = query.order_by(SellerProfile.id.desc()).limit(200).all()
    return APIResponse(data=[
        {
            "id": profile.id,
            "store_name": profile.store_name,
            "status": profile.status,
            "name": user.name,
            "email": user.email,
            "created_at": getattr(profile, "created_at", None),
        }
        for profile, user in rows
    ])


@router.post("/sellers/{profile_id}/status")
def set_seller_status(
    profile_id: int,
    update: SellerStatusUpdate,
    background: BackgroundTasks,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    profile = db.query(SellerProfile).filter(SellerProfile.id == profile_id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Seller not found")
    user = db.query(User).filter(User.id == profile.user_id).first()

    profile.status = update.status
    if user:
        if update.status in {"rejected", "suspended"}:
            _revoke_sessions(db, user.id)
    if update.status in {"rejected", "suspended"}:
        # Hide the seller's listings; they are restored only by the seller after re-approval.
        db.query(Product).filter(Product.seller_id == profile.user_id).update(
            {"is_active": False}, synchronize_session=False
        )
    db.commit()

    if user:
        background.add_task(
            email_service.safe_send, email_service.send_account_status_email,
            user.email, user.name, "seller", update.status, update.reason,
        )
    return APIResponse(data={"id": profile.id, "status": profile.status})


@router.get("/delivery-partners")
def list_delivery_partners(
    status: str | None = Query(default=None, pattern="^(pending|approved|rejected|suspended)$"),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    query = db.query(DeliveryPartner, User).join(User, User.id == DeliveryPartner.user_id)
    if status:
        query = query.filter(DeliveryPartner.status == status)
    rows = query.order_by(DeliveryPartner.id.desc()).limit(200).all()
    return APIResponse(data=[
        {"id": p.id, "status": p.status, "phone": p.phone, "name": u.name, "email": u.email}
        for p, u in rows
    ])


@router.post("/delivery-partners/{partner_id}/status")
def set_delivery_status(
    partner_id: int,
    update: SellerStatusUpdate,
    background: BackgroundTasks,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.id == partner_id).first()
    if not partner:
        raise HTTPException(status_code=404, detail="Delivery partner not found")
    user = db.query(User).filter(User.id == partner.user_id).first()

    partner.status = update.status
    if user and update.status in {"rejected", "suspended"}:
        _revoke_sessions(db, user.id)
    db.commit()

    if user:
        background.add_task(
            email_service.safe_send, email_service.send_account_status_email,
            user.email, user.name, "delivery", update.status, update.reason,
        )
    return APIResponse(data={"id": partner.id, "status": partner.status})
