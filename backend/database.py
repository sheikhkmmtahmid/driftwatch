import os
from contextlib import contextmanager

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase

load_dotenv()

_DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://driftwatch:driftwatch@localhost:5432/driftwatch",
)

# pool_pre_ping drops stale connections before checkout — critical for RDS which
# closes idle connections after ~300s at the proxy layer
engine = create_engine(
    _DATABASE_URL,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
    echo=False,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def init_db() -> None:
    """Create all tables that don't already exist. Safe to call on every startup."""
    from backend import models_db  # noqa: F401 — registers ORM classes with Base
    Base.metadata.create_all(bind=engine)


@contextmanager
def get_session():
    """Yield a SQLAlchemy session and guarantee cleanup even on error."""
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
