import asyncio
from pathlib import Path

import asyncpg
from alembic import command
from alembic.config import Config
from sqlalchemy import Enum

from api.generated import metadata

ENUMS = """
SELECT typname::text, array_agg(enumlabel::text ORDER BY enumsortorder)
FROM pg_type JOIN pg_enum ON enumtypid = pg_type.oid GROUP BY typname
"""


def test_enums_match_the_models(new_database, monkeypatch) -> None:
    """Alembic's own check does not compare the values of an enum."""
    url = new_database("migrations")
    monkeypatch.setenv("DATABASE_URL", url)
    config = Config(Path(__file__).parents[1] / "alembic.ini")

    async def in_database() -> dict[str, list[str]]:
        connection = await asyncpg.connect(url.replace("+asyncpg", ""))
        rows = await connection.fetch(ENUMS)
        await connection.close()
        return dict(map(tuple, rows))

    columns = [column.type for table in metadata.tables.values() for column in table.columns]
    in_models = {kind.name: kind.enums for kind in columns if isinstance(kind, Enum)}
    command.upgrade(config, "head")
    assert asyncio.run(in_database()) == in_models
    command.downgrade(config, "base")
    assert asyncio.run(in_database()) == {}
    command.upgrade(config, "head")
