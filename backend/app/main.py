import logging

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.account import router as account_router
from app.api.address import router as address_router
from app.api.admin import router as admin_router
from app.api.auth import router as auth_router
from app.api.cart import router as cart_router
from app.api.orders import router as orders_router
from app.api.products import router as products_router
from app.api.seller import router as seller_router
from app.api.webhooks import router as webhooks_router
from app.core.config import settings
from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.exceptions.exceptions import AppException
from app.exceptions.handlers import app_exception_handler
from app.models.user import User
from app.schemas.common import APIResponse

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL, logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("dresssync")

# Interactive docs are only exposed outside production.
app = FastAPI(
    title="DressSync API",
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)

# Local development origins are only allowed outside production.
allowed_origins = set() if settings.is_production else {"http://localhost:3000", "http://127.0.0.1:3000"}
if settings.FRONTEND_URL and settings.FRONTEND_URL != "*":
    allowed_origins.add(settings.FRONTEND_URL)
allowed_origins.update(origin for origin in settings.CORS_ORIGINS if origin != "*")

app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(allowed_origins),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.add_exception_handler(AppException, app_exception_handler)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    # Log the traceback server-side; never leak internals (or secrets embedded in them) to clients.
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"success": False, "detail": "Internal server error"},
    )

app.include_router(auth_router, prefix="/api/auth", tags=["Authentication"])
app.include_router(products_router, prefix="/api/v1/products", tags=["Products"])
app.include_router(orders_router, prefix="/api/orders", tags=["Orders and Payments"])
app.include_router(address_router, prefix="/api/addresses", tags=["Addresses"])
app.include_router(account_router, prefix="/api/account", tags=["Customer Account"])
app.include_router(cart_router, prefix="/api", tags=["Cart and Wishlist"])
app.include_router(seller_router, prefix="/api/seller", tags=["Seller"])
app.include_router(admin_router, prefix="/api/admin", tags=["Admin"])
app.include_router(webhooks_router, prefix="/api/webhooks", tags=["Webhooks"])


@app.get("/")
def root():
    return APIResponse(data={"message": "DressSync API is running"})


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/ready")
def ready(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return {"status": "ready"}


@app.post("/users")
def create_user():
    raise HTTPException(
        status_code=410,
        detail="Direct user creation is disabled. Use /api/auth/register to verify an email address.",
    )


# NOTE: the former unauthenticated `GET /users` (which listed every user's name
# and e-mail) has been removed. Administrators use /api/admin/* instead.


@app.get("/profile")
def get_profile(current_user: User = Depends(get_current_user)):
    return APIResponse(
        data={
            "message": "You are authenticated",
            "user_id": current_user.id,
            "name": current_user.name,
            "email": current_user.email,
            "phone": current_user.phone,
            "role": current_user.role,
        }
    )
