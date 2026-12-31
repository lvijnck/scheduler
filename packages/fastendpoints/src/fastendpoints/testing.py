"""Test helpers and pytest fixtures. Load them with `-p fastendpoints.testing`.

This needs pytest and testcontainers, which are not dependencies of this package.
"""

import asyncio
import json
import threading
import time
from collections.abc import Callable, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import asyncpg
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from testcontainers.community.postgres import PostgresContainer


class TokenIssuer:
    """A small OpenID Connect provider. It signs tokens with its own throwaway key."""

    audience = "test-api"

    def __enter__(self) -> "TokenIssuer":
        self.key = ec.generate_private_key(ec.SECP256R1())
        public = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(self.key.public_key()))
        issuer = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                if self.path == "/keys":
                    body = {"keys": [{**public, "kid": "test", "use": "sig", "alg": "ES256"}]}
                else:
                    body = {"issuer": issuer.url, "jwks_uri": f"{issuer.url}/keys"}
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())

            def log_message(self, *args: Any) -> None:
                pass

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._server.server_port}"
        threading.Thread(target=self._server.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *args: Any) -> None:
        self._server.shutdown()
        self._server.server_close()

    def token(self, sub: str, *, key: Any = None, algorithm: str = "ES256", **claims: Any) -> str:
        payload = {
            "iss": self.url,
            "aud": self.audience,
            "sub": sub,
            "exp": time.time() + 3600,
            **claims,
        }
        payload = {name: value for name, value in payload.items() if value is not None}
        return jwt.encode(payload, key or self.key, algorithm, headers={"kid": "test"})

    def headers(self, sub: str, **claims: Any) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token(sub, **claims)}"}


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
