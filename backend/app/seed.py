"""Database bootstrap: create tables and the default administrator account."""

import logging

from sqlalchemy import inspect, text

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.models import User
from app.security import hash_password

log = logging.getLogger("networkguard.seed")


def _migrate_schema() -> None:
    """Additive, non-destructive column migrations for existing databases."""
    inspector = inspect(engine)
    if "companies" not in inspector.get_table_names():
        return
    columns = {c["name"] for c in inspector.get_columns("companies")}
    if "city" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE companies ADD COLUMN city VARCHAR(120)"))
        log.info("Migrated: added companies.city column")


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    _migrate_schema()

    db = SessionLocal()
    try:
        email = settings.ADMIN_EMAIL.lower()
        if not db.query(User).filter(User.email == email).first():
            db.add(
                User(
                    name=settings.ADMIN_NAME,
                    email=email,
                    password_hash=hash_password(settings.ADMIN_PASSWORD),
                    role="admin",
                )
            )
            db.commit()
            log.info("Default administrator created: %s", email)
    finally:
        db.close()
