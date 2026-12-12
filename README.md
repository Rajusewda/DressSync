# DressSync — AI-powered fashion marketplace

DressSync is a fashion & accessories marketplace with an AI stylist.

- **Frontend** — Next.js 16 / React 19 / Tailwind 4 (`frontend/`)
- **Backend** — FastAPI + SQLAlchemy + PostgreSQL/pgvector (`backend/`)
- **AI** — sentence-transformers embeddings, semantic search, Gemini-powered RAG stylist
- **Payments** — Razorpay (checkout + webhook) · **Email** — SMTP

## Quick start

```bash
cp .env.example .env            # fill in secrets (never commit .env)
docker compose up -d            # PostgreSQL with pgvector

cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head            # creates/updates the schema (idempotent, non-destructive)
python -m scripts.reindex_embeddings        # (re)build AI search embeddings for catalogue products
python -m scripts.create_admin --email you@example.com --name "Admin"
uvicorn app.main:app --reload   # http://127.0.0.1:8000  (docs at /docs when ENVIRONMENT != production)

cd ../frontend
cp .env.example .env.local 2>/dev/null || true   # NEXT_PUBLIC_API_URL, BACKEND_API_URL, NEXT_PUBLIC_SITE_URL
npm install && npm run dev      # http://localhost:3000
```

Frontend env: `NEXT_PUBLIC_API_URL` (browser → API), `BACKEND_API_URL` (server → API, optional), `NEXT_PUBLIC_SITE_URL` (canonical URL for SEO).

## Roles & workflows

| Role | Sign in | Notes |
|---|---|---|
| Customer | `/login` | Email-verified (OTP). Cart & wishlist sync to the account; guests keep a local cart that is merged on sign-in. |
| Seller | `/seller/login` | Registers as *pending*; an admin approves in `/admin/dashboard`. Approved sellers manage **their own** products at `/seller/products`. |
| Admin | `/admin/login` | Created with `scripts.create_admin`. Approves / rejects / suspends sellers and delivery partners (email notification sent). |
| Delivery | `/delivery/login` | Registration + approval only; delivery assignment is not built yet. |

## Payments

Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, then add a webhook in the Razorpay dashboard:
`POST https://<api>/api/webhooks/razorpay` with events `payment.captured`, `order.paid`, `payment.failed`.
Orders are confirmed by the browser verify call **or** the webhook (whichever arrives first, idempotently), so closing the tab after paying no longer loses the order.

## AI search

Semantic search and the stylist only return products that exist in the `products` table **and** have an embedding. After importing or
adding products run `python -m scripts.reindex_embeddings` (seller-created products are indexed automatically in the background).
Configure the model with `GEMINI_MODEL` and `GEMINI_API_KEY`.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && pytest
cd frontend && npm run lint && npm run build
```

## Branding

Official logos live in `frontend/public/brand/` (unmodified). The navbar/footer/auth screens inline the same lockup so the Outfit brand typeface applies.
Emails use a text wordmark; set `EMAIL_LOGO_URL` to a PNG export of the logo to show the image (most mail clients block SVG).
