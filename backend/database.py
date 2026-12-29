from collections.abc import Generator

from sqlalchemy import create_engine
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
