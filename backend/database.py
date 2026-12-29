from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from core.config import settings

# Why: Neon free-tier Postgres scales to zero when idle and drops stale TLS sockets.
# `pool_pre_ping=True` validates a socket before checkout, and `pool_recycle=300`
# refreshes connections every 5 minutes to prevent sudden SSL EOF errors.
engine = create_engine(
    settings.sqlalchemy_database_url,
    pool_pre_ping=True,
    pool_recycle=300,
    pool_size=5,
    max_overflow=5,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Shared SQLAlchemy 2.0 declarative base inherited by all ORM models."""


def get_db() -> Generator[Session, None, None]:
    """Yield one database session per request and always return it to the pool."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create missing tables and the partial unique index for active queue entries."""
    # Why: Importing models ensures every ORM table is registered on Base.metadata before
    # create_all runs, letting fresh Neon PostgreSQL databases initialize automatically.
    import models  # noqa: F401

    Base.metadata.create_all(bind=engine)

    # Why: Explicit IF NOT EXISTS DDL keeps the DB-level queue idempotency lock guaranteed
    # even on existing tables where create_all skips index creation.
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_active_student_prof_queue "
                "ON queue_entries (prof_id, student_id) "
                "WHERE student_id IS NOT NULL "
                "AND status IN ('WAITING', 'CALLED', 'ON_THE_WAY', 'IN_MEETING', 'PAUSED')"
            )
        )
