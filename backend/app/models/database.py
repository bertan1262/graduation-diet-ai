from typing import Generator, Optional
from sqlalchemy import create_engine, inspect, text # type: ignore
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker # type: ignore
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase # type: ignore
from beanie import init_beanie # type: ignore
from app.core.config import settings


# =====================================================================
# 1. RELATIONAL DATABASE (PostgreSQL + SQLAlchemy 2.0)
#    Used for structured, ACID-compliant data: Users, Profiles, Meals
# =====================================================================

class Base(DeclarativeBase):
    """Base class for all SQLAlchemy 2.0 relational ORM models."""
    pass


def _normalize_database_url(database_url: str) -> str:
    """
    Ensures SQLAlchemy 2.1+ explicitly uses the installed `psycopg2-binary` driver
    when a plain `postgresql://` or `postgres://` URL is configured.
    """
    if database_url.startswith("postgres://"):
        return database_url.replace("postgres://", "postgresql+psycopg2://", 1)
    if database_url.startswith("postgresql://"):
        return database_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return database_url


def _engine_connect_args(database_url: str) -> dict:
    """Fail fast (3s) when PostgreSQL is unreachable instead of hanging requests."""
    if database_url.startswith("postgres"):
        return {"connect_timeout": 3}
    if database_url.startswith("sqlite"):
        return {"check_same_thread": False}
    return {}


engine = create_engine(
    _normalize_database_url(settings.DATABASE_URL),
    pool_pre_ping=True,  # Verifies connection health before checkout from pool
    echo=False,
    connect_args=_engine_connect_args(settings.DATABASE_URL),
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a PostgreSQL database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Alias for backward compatibility
get_session = get_db


def _ensure_profile_columns() -> None:
    """
    Idempotently adds newly introduced clinical columns to existing `user_profiles`
    tables so existing Docker/local PostgreSQL volumes upgrade without losing data.
    """
    inspector = inspect(engine)
    if not inspector.has_table("user_profiles"):
        return

    existing = {col["name"] for col in inspector.get_columns("user_profiles")}
    migrations = {
        "has_b12_deficiency": "BOOLEAN NOT NULL DEFAULT FALSE",
        "has_iron_deficiency": "BOOLEAN NOT NULL DEFAULT FALSE",
        "has_magnesium_deficiency": "BOOLEAN NOT NULL DEFAULT FALSE",
        "is_obese": "BOOLEAN NOT NULL DEFAULT FALSE",
        "adjusted_weight_kg": "DOUBLE PRECISION",
        "practical_bmr": "DOUBLE PRECISION",
        "practical_tdee": "DOUBLE PRECISION",
        "recommended_water_ml": "INTEGER NOT NULL DEFAULT 2000",
    }
    missing = {k: v for k, v in migrations.items() if k not in existing}
    if not missing:
        return

    with engine.begin() as conn:
        for col_name, col_ddl in missing.items():
            conn.execute(text(f"ALTER TABLE user_profiles ADD COLUMN {col_name} {col_ddl}"))


def _ensure_meal_log_columns() -> None:
    """Safely adds new MealLog columns to existing tables."""
    inspector = inspect(engine)
    if not inspector.has_table("meal_logs"):
        return
    existing = {col["name"] for col in inspector.get_columns("meal_logs")}
    if "name" in existing:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE meal_logs ADD COLUMN name VARCHAR(120)"))


def init_postgres_db() -> None:
    """Creates all PostgreSQL tables registered on Base.metadata and applies safe column additions."""
    import app.models.user  # noqa: F401
    import app.models.nutrition  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_profile_columns()
    _ensure_meal_log_columns()


# =====================================================================
# 2. NOSQL DOCUMENT DATABASE (MongoDB + Motor + Beanie ODM)
#    Used for unstructured/high-write Chat Logs & Guardrail Audit Logs
# =====================================================================

_mongo_client: Optional[AsyncIOMotorClient] = None


async def init_nosql_db() -> None:
    """
    Initializes the async MongoDB connection and Beanie document models.
    Raises if MongoDB is unreachable (checked with a `ping`, 3s timeout) so the
    caller can decide what to do (see app/services/chat_history.py).
    """
    global _mongo_client
    from app.models.chat_log import ChatLogDocument

    client = AsyncIOMotorClient(settings.MONGODB_URL, serverSelectionTimeoutMS=3000)
    try:
        await client.admin.command("ping")
        database: AsyncIOMotorDatabase = client[settings.MONGODB_DB_NAME]
        await init_beanie(
            database=database,
            document_models=[ChatLogDocument],
        )
    except Exception:
        client.close()
        raise

    _mongo_client = client


async def close_nosql_db() -> None:
    """Cleanly closes the MongoDB client connection on application shutdown."""
    global _mongo_client
    if _mongo_client is not None:
        _mongo_client.close()
        _mongo_client = None


def get_nosql_db() -> AsyncIOMotorDatabase:
    """Returns the active MongoDB database instance."""
    if _mongo_client is None:
        raise RuntimeError("MongoDB client has not been initialized. Call init_nosql_db() first.")
    return _mongo_client[settings.MONGODB_DB_NAME]