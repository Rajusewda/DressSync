# DressSync backend (FastAPI)

## Requirements
Python 3.12, PostgreSQL 16 with the `pgvector` extension (>= 0.5 for the HNSW index). Config comes from environment variables
(a local `.env` is read but never overridden or printed). See the repository `.env.example`.

| Variable | Needed for | Notes |
|---|---|---|
| `DATABASE_URL`, `SECRET_KEY` (>= 32 chars) | always | the API refuses to start without them |
| `FRONTEND_URL`, `CORS_ORIGINS` | CORS | localhost origins are only allowed when `ENVIRONMENT != production` |
| `ENVIRONMENT` | `production` hides `/docs` and local CORS origins | |
| `TRUST_PROXY_HEADERS`, `TRUSTED_PROXY_HOPS` | rate limiting behind a proxy | the client IP is taken from the **right** of `X-Forwarded-For` (default 1 hop) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | payments | unset -> checkout/webhook answer 503 |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI stylist | unset -> `/ask` answers 503 |
| `SMTP_*` | verification / reset / notification e-mails | |
| `EXTERNAL_TIMEOUT_SECONDS` (20) | max wait for Razorpay / Gemini | |
| `LOG_LEVEL` (INFO) | logging | secrets are never logged |

## Run
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head          # NEVER point this at a database you have not backed up
uvicorn app.main:app --reload # health: GET /health  readiness: GET /health/ready
python -m scripts.create_admin --email you@example.com
python -m scripts.reindex_embeddings
```

## Test
```bash
pip install -r requirements-dev.txt
pytest                                        # unit + API tests on in-memory SQLite, Razorpay/Gemini/SMTP faked
pytest tests/test_migrations_static.py        # migration safety checks, no database
TEST_DATABASE_URL=postgresql://u:p@localhost:5432/dresssync_test pytest -m postgres   # real Postgres + pgvector (empty DB whose name contains "test")
```
`manual_checks/` are NOT tests: they write to the database in `DATABASE_URL` and refuse to run unless `ALLOW_MANUAL_DB_CHECKS=1`.

## Migration safety
* `98e19da5f5ba` used to `DROP TABLE product_embeddings_backup_vc_test` (a table no migration creates). It no longer does;
  it is idempotent and refuses (without changing data) to add `UNIQUE(product_id)` if duplicates exist.
  Drop that backup yourself, deliberately, when you no longer need it.
* `a1b2c3d4e5f6` marks every currently active user as e-mail-verified (one-off backfill when the column is introduced).
* Every migration test above runs on a disposable database; no script resets or deletes data.
