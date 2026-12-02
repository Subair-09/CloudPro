from collections.abc import Generator
from urllib.parse import urlparse
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool
from .config import get_settings


class Base(DeclarativeBase):
    pass


def _build_connect_args() -> dict[str, object]:
    settings = get_settings()
    url = settings.database_url

    if url.startswith("sqlite"):
        return {"check_same_thread": False}

    connect_args: dict[str, object] = {}
    if settings.is_postgres:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        is_local = host in {"localhost", "127.0.0.1", "::1"}

        # Enforce SSL for Supabase and remote PostgreSQL connections unless explicitly overridden in URL
        if "sslmode=" not in url and (not is_local or settings.db_ssl_mode == "require"):
            connect_args["sslmode"] = settings.db_ssl_mode or "require"

        # Disable psycopg3 prepared statements when connected through Supabase PgBouncer transaction pooler
        if settings.is_supabase_transaction_pooler:
            connect_args["prepare_threshold"] = None

        connect_args["connect_timeout"] = 10

    return connect_args


def build_engine() -> Engine:
    settings = get_settings()
    connect_args = _build_connect_args()

    if settings.database_url.startswith("sqlite"):
        return create_engine(
            settings.database_url,
            pool_pre_ping=True,
            connect_args=connect_args,
        )

    if settings.is_supabase_transaction_pooler:
        return create_engine(
            settings.database_url,
            poolclass=NullPool,
            pool_pre_ping=True,
            connect_args=connect_args,
        )

    return create_engine(
        settings.database_url,
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_recycle=settings.db_pool_recycle,
        pool_pre_ping=True,
        connect_args=connect_args,
    )


engine = build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health() -> tuple[bool, str]:
    """Verify database connectivity using a lightweight query without exposing DSN/secrets."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True, "connected"
    except SQLAlchemyError:
        return False, "disconnected"
