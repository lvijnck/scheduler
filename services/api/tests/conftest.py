import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

# api.main reads these on import; the client fixture then replaces what it built from them.
os.environ |= {
    "DATABASE_URL": "postgresql+asyncpg://unused.invalid/unused",
    "OIDC_ISSUER": "https://unused.invalid",
    "OIDC_AUDIENCE": "unused",
}

from api.main import app  # noqa: E402
from fastendpoints import FastEndpoints, OIDCAuth  # noqa: E402

SERVICE = Path(__file__).parents[1]


@pytest.fixture(scope="session")
def client(new_database, issuer) -> TestClient:
    url = new_database("api")
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("DATABASE_URL", url)
        config = Config(SERVICE / "alembic.ini")
        command.upgrade(config, "head")
        command.check(config)  # fails if a model change has no migration
    # NullPool: the test client uses a new event loop for every request.
    engine = create_async_engine(url, poolclass=NullPool)
    FastEndpoints(engine, OIDCAuth(issuer.url, issuer.audience)).install(app)
    return TestClient(app)
