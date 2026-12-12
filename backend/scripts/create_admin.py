"""Create (or promote) an administrator account.

Usage (from backend/):
    python -m scripts.create_admin --email admin@example.com --name "Site Admin"
The password is read from the ADMIN_PASSWORD env var or prompted for; it is
never passed on the command line.
"""
import argparse
import getpass
import os

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User

from datetime import datetime, timezone


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a DressSync administrator")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", default="Administrator")
    args = parser.parse_args()

    password = os.getenv("ADMIN_PASSWORD") or getpass.getpass("Admin password: ")
    if len(password) < 12:
        raise SystemExit("Password must be at least 12 characters.")

    email = args.email.strip().lower()
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).first()
        if user and user.role != "admin":
            raise SystemExit(f"{email} already exists with role '{user.role}'. Use a different email.")
        if user:
            user.password_hash = hash_password(password)
            user.is_active = True
            print(f"Updated administrator {email}")
        else:
            db.add(User(
                name=args.name.strip(), email=email, password_hash=hash_password(password),
                role="admin", is_active=True,
                email_verified_at=datetime.now(timezone.utc).replace(tzinfo=None),
            ))
            print(f"Created administrator {email}")
        db.commit()


if __name__ == "__main__":
    main()
