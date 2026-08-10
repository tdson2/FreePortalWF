from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings

settings = get_settings()

engine = create_async_engine(settings.database_url, echo=False, future=True)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


def _add_missing_columns(conn: AsyncConnection, table: str, columns: dict[str, str]) -> None:
    """Minimal poor-man's migration for SQLite: `create_all` only creates
    missing *tables*, not columns added to a model after the table already
    exists on disk. Good enough for this app's scale without pulling in a
    full migration framework — adds any column in `columns` (name -> SQL
    type/default clause) that isn't already present.
    """
    existing = {row[1] for row in conn.exec_driver_sql(f"PRAGMA table_info({table})").fetchall()}
    for name, ddl in columns.items():
        if name not in existing:
            conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}")


async def init_db():
    from app.db import models  # noqa: F401  (register models on metadata)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(
            _add_missing_columns,
            "devices",
            {
                "is_portal_authorized": "BOOLEAN DEFAULT 0",
                "portal_name": "VARCHAR(128)",
                "portal_phone": "VARCHAR(32)",
                "portal_authorized_at": "DATETIME",
            },
        )
