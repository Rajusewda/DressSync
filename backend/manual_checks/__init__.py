"""Manual, DESTRUCTIVE-capable checks that talk to whatever DATABASE_URL points at.

They are not pytest tests (see backend/tests). To avoid running them against a real
database by accident they refuse to start unless explicitly allowed:

    ALLOW_MANUAL_DB_CHECKS=1 python -m manual_checks.check_embedding_storage
"""
import os

if os.getenv("ALLOW_MANUAL_DB_CHECKS") != "1":
    raise SystemExit(
        "manual_checks write to (and clean up in) the database configured by DATABASE_URL. "
        "Point DATABASE_URL at a disposable test database and set ALLOW_MANUAL_DB_CHECKS=1 to run them."
    )
