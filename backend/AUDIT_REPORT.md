# DressSync backend audit

**Method / limits.** Static review of every file under `backend/`, migration analysis, fixes, and a new test suite. The audit sandbox had
**no network and no PostgreSQL / FastAPI / SQLAlchemy / pydantic / pytest**, so the API and the DB-backed tests were **never executed**.
Only code that needs nothing but the standard library + PyJWT was run (59 checks, see below). Everything marked *unrun* needs `pytest` on your machine.

## Confirmed issues and fixes

| # | Sev | Finding (evidence) | Status |
|---|---|---|---|
| 1 | **Critical** | `98e19da5f5ba` ran `op.drop_table('product_embeddings_backup_vc_test')` unconditionally. No migration creates that table (grep), so a fresh DB could never reach `head`; on a DB that had the backup it was destroyed. Its downgrade used `pgvector` without importing it (NameError). The UNIQUE(product_id) step also failed opaquely when duplicates exist. | **Fixed** - migration is non-destructive + idempotent, duplicates produce a clear error with no data change. Backup table is left alone (drop it yourself when ready). |
| 2 | **Critical** | Account takeover in registration: a re-registration of a *pending* e-mail replaced the password (my earlier "fix" for a stale-password bug; the original code had the mirror-image pre-hijack). An attacker could set the password the owner then activates by entering their own OTP. | **Fixed** - credentials of a pending account are frozen while a live code exists; replaced only after the code expires. Trade-off: re-submitting within 5 min keeps the first password (message says so). |
| 3 | High | Rate-limit bypass: with `TRUST_PROXY_HEADERS=true` the **left-most** `X-Forwarded-For` entry (client-controlled) was the key. | **Fixed** - right-most trusted hop (`TRUSTED_PROXY_HOPS`, default 1). |
| 4 | High | RAG held a pooled DB connection for the whole Gemini call and Gemini had no timeout -> pool exhaustion / hung workers. | **Fixed** - connection released before the LLM call; `EXTERNAL_TIMEOUT_SECONDS` (default 20) applied. |
| 5 | High | `verify-payment` called Razorpay (no timeout) while holding `FOR UPDATE` locks on order/payment. | **Fixed** - validate read-only, call provider unlocked, then a short locked re-check + finalise (webhook race handled); Razorpay HTTP timeout. |
| 6 | High | `/products/search` leaked raw 500s when the embedding model / pgvector failed. | **Fixed** - 503 JSON. |
| 7 | Medium | `refresh_sessions` grew forever (every login/rotation). | **Fixed** - a user's sessions dead for > 7 days are pruned at login. |
| 8 | Medium | Production CORS always allowed `localhost:3000`. | **Fixed** - only outside `ENVIRONMENT=production`. |
| 9 | Medium | JWT decode did not require `exp`. | **Fixed** (`require: exp`; old tokens carry `exp`). |
| 10 | Medium | Seller-written text is placed in LLM prompts (stored prompt injection). | **Mitigated** - markup/control chars stripped, `<product_data>` delimiting, length caps. Cannot be eliminated; answers are display-only. |
| 11 | Medium | No logging config; unhandled errors returned plain-text 500. | **Fixed** - `LOG_LEVEL`, JSON `{"detail":"Internal server error"}`, traceback only in logs. |
| 12 | Medium | `manual_checks/*` write/delete rows in whatever `DATABASE_URL` points to. | **Fixed** - refuse to run without `ALLOW_MANUAL_DB_CHECKS=1`. |
| 13 | Low | Stale `tests/test_email_auth.py` constructed requests without the required `phone`; `requirement-dev.txt` pointed to a missing file. | Fixed earlier / verified. |

## Reviewed and found correct (no change)
Argon2 password hashing; timing-equalised login; refresh rotation with row lock; OTP/reset single-use, hashed, attempt/cooldown limits; all
queries via SQLAlchemy ORM with escaped `LIKE` (no SQL injection found); ownership checks on addresses, orders, sessions, cart, seller
products/orders (404 on foreign ids); role guards on admin/seller/customer routes; server-side pricing; Razorpay signature, amount and
currency checks; webhook HMAC over the raw body with constant-time compare; idempotent finalisation; `.env` never touched; no secret in logs/responses.

## Reported, NOT changed (needs your decision / would change behaviour)
* **Missing features:** order fulfilment transitions (nothing moves an order past `confirmed`, yet seller revenue counts `shipped/delivered`), delivery partner
  workflow (only register/login/admin-approval exist), cancellations/refunds, password recovery for seller/delivery/admin, intent-detection service
  (prompt + manual check exist, nothing wired), stock reservation.
* **Medium:** verification/reset e-mails are sent inside the DB transaction (row locks held up to the SMTP timeout); overselling is possible
  (stock is checked at order creation, decremented at payment; clamped and logged); in-memory rate limiter is per process (use Redis if you run several workers).
* **Low:** default-address uniqueness is not enforced by a DB partial unique index; no refresh-token reuse detection (multi-tab refresh would log users out);
  registration returns 409 for existing e-mails (enumeration); public product API exposes exact `stock_quantity`; `ILIKE '%term%'` search/facets have no trigram index (fine for thousands of rows);
  re-approving a suspended seller does not re-activate their listings; `a1b2c3d4e5f6` marks all currently active users as verified (intentional one-off backfill).
* **Frontend-contract notes:** no contract was changed. Only visible differences: the `register` message when credentials are frozen, 500 responses now JSON, 503 on AI/search outages.

## Test status
Run with a stand-in runner (pytest unavailable): `test_pure_logic.py`, `test_migrations_static.py` -> **59 passed, 0 failed**. The migration tests were also run against the
*original* migration and correctly **failed 3** checks (drop_table, backup-table reference, missing pgvector import).
Written but **unrun** (need `pip install -r requirements-dev.txt`): API/auth/RBAC/catalog/cart/orders/webhook/seller/admin/AI-mock tests (SQLite, faked Razorpay/Gemini/SMTP).
Written, **skipped by default** (need real PostgreSQL+pgvector via `TEST_DATABASE_URL`): `tests/integration/test_postgres.py` (fresh upgrade/downgrade, schema drift, HNSW, real vector search).
Needing real external credentials: none are exercised; real Razorpay/Gemini/SMTP behaviour is untested.
