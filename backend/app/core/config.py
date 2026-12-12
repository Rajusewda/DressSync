"""Application settings.

Only settings the API cannot boot without are validated at import time
(database + signing secret). Third-party credentials (Razorpay, Gemini, SMTP)
are validated where they are used so the API, tests and local development work
without them and the affected endpoints answer with a clear 503 instead.
"""
import os

from dotenv import load_dotenv

load_dotenv()


def _csv(name: str) -> list[str]:
    return [part.strip().rstrip("/") for part in os.getenv(name, "").split(",") if part.strip()]


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, "").strip() or default)
    except ValueError:
        return default


def _float_or_none(name: str) -> float | None:
    raw = os.getenv(name, "").strip()
    if not raw:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


class Settings:
    APP_NAME = "DressSync"

    def __init__(self) -> None:
        self.ENVIRONMENT = os.getenv("ENVIRONMENT", "development").strip().lower()
        self.DATABASE_URL = os.getenv("DATABASE_URL")
        self.SECRET_KEY = os.getenv("SECRET_KEY")

        self.GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
        # Model name is configurable; the default is the value the project already used.
        self.GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()

        self.RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID")
        self.RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET")
        self.RAZORPAY_WEBHOOK_SECRET = os.getenv("RAZORPAY_WEBHOOK_SECRET")

        self.FRONTEND_URL = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
        self.CORS_ORIGINS = _csv("CORS_ORIGINS")

        # Set to "true" only when running behind a trusted reverse proxy
        # (Render, Vercel, nginx) so rate limits use the real client address.
        self.TRUST_PROXY_HEADERS = os.getenv("TRUST_PROXY_HEADERS", "false").strip().lower() == "true"
        # Number of trusted reverse proxies in front of the API. The client address is taken
        # from the RIGHT of X-Forwarded-For (entries added by our own proxies); the left-most
        # entries are attacker-controlled and must never be trusted.
        self.TRUSTED_PROXY_HOPS = max(1, _int("TRUSTED_PROXY_HOPS", 1))

        # Upper bound (seconds) for calls to Razorpay / Gemini so a slow provider can never hang a request.
        self.EXTERNAL_TIMEOUT_SECONDS = max(1, _int("EXTERNAL_TIMEOUT_SECONDS", 20))
        self.LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").strip().upper()

        # Optional relevance cut-off for semantic search (cosine distance).
        self.SEMANTIC_MAX_DISTANCE = _float_or_none("SEMANTIC_MAX_DISTANCE")

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def razorpay_configured(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID and self.RAZORPAY_KEY_SECRET)

    def validate(self) -> None:
        if not self.DATABASE_URL:
            raise RuntimeError("DATABASE_URL is not configured")

        if not self.SECRET_KEY or len(self.SECRET_KEY) < 32:
            raise RuntimeError(
                "SECRET_KEY must be configured with a strong secret "
                "of at least 32 characters"
            )


settings = Settings()
settings.validate()
