"""Fixtures shared by all workspace members."""

import asyncio
from collections.abc import Callable, Iterator

import asyncpg
import pytest
from testcontainers.community.postgres import PostgresContainer

from fastendpoints.testing import TokenIssuer


@pytest.fixture(scope="session")
def new_database() -> Iterator[Callable[[str], str]]:
    """Create an empty database and return its SQLAlchemy URL."""
    with PostgresContainer("postgres:18.7", driver=None) as postgres:
        url = postgres.get_connection_url()

        def create(name: str) -> str:
            async def run() -> None:
                connection = await asyncpg.connect(url)
                await connection.execute(f'CREATE DATABASE "{name}"')
                await connection.close()

            asyncio.run(run())
            base = url.rsplit("/", 1)[0].replace("postgresql://", "postgresql+asyncpg://")
            return f"{base}/{name}"

        yield create


@pytest.fixture(scope="session")
def issuer() -> Iterator[TokenIssuer]:
    with TokenIssuer() as issuer:
        yield issuer
