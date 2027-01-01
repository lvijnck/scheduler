import asyncio
import importlib.util
import socket
import threading
import time
from collections.abc import Iterator
from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
import uvicorn
from alembic import command
from alembic.config import Config
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from api.main import app
from fastendpoints import FastEndpoints, OIDCAuth

SERVICE = Path(__file__).parents[1]
FAKE_MOLLIE = SERVICE.parents[1] / "deploy" / "mollie" / "fake_mollie.py"

# The Monday after next, at midnight.
MONDAY = datetime.now(ZoneInfo("Europe/Amsterdam")).replace(
    hour=0, minute=0, second=0, microsecond=0
)
MONDAY += timedelta(days=14 - MONDAY.weekday())


@pytest.fixture(scope="session")
def client(new_database, issuer, mollie) -> TestClient:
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


@pytest.fixture(scope="session")
def mollie() -> Iterator[str]:
    """The URL of the fake Mollie that `make up` also uses."""
    spec = importlib.util.spec_from_file_location("fake_mollie", FAKE_MOLLIE)
    fake = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fake)
    with socket.socket() as listener, pytest.MonkeyPatch.context() as patch:
        listener.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{listener.getsockname()[1]}"
        for name, value in {
            "SECRET_FIELDS_KEY": Fernet.generate_key().decode(),
            "PAYMENT_TESTMODE": "true",
            "PUBLIC_URL": "http://website",
            "MOLLIE_CLIENT_ID": "app_test",
            "MOLLIE_CLIENT_SECRET": "secret",
            "MOLLIE_API_URL": url,
        }.items():
            patch.setenv(name, value)
        server = uvicorn.Server(uvicorn.Config(fake.app, log_level="warning"))
        threading.Thread(target=server.run, args=([listener],), daemon=True).start()
        while not server.started:
            time.sleep(0.01)
        yield url
        server.should_exit = True


class Site:
    """A location in Amsterdam, open from Monday to Friday evening, with one activity."""

    monday = MONDAY

    def __init__(self, client: TestClient, headers: dict[str, str]):
        self.client, self.headers = client, headers
        tenant = self.add("/tenants", name="Escape Inc")
        self.tenant = f"/tenants/{tenant}"
        country = client.get("/countries").json()["items"][0]["id"]
        zones = client.get("/timezones").json()["items"]
        self.location = self.new_location(
            country_id=country,
            timezone_id=next(z["id"] for z in zones if z["name"] == "Europe/Amsterdam"),
        )
        # Free, so that most tests need no payment.
        self.activity = self.add(
            f"{self.tenant}/activities", name="Escape", duration_minutes=60, base_price=0
        )
        opens = MONDAY - timedelta(weeks=2) + timedelta(hours=10)
        closes = opens + timedelta(days=4, hours=12)
        self.add(f"{self.location}/opening_slots",
                 starts_at=opens.isoformat(), ends_at=closes.isoformat())  # fmt: skip

    def add(self, url: str, **body) -> str:
        response = self.client.post(url, json=body, headers=self.headers)
        assert response.status_code == 201, response.text
        return response.json()["id"]

    def new_location(self, **body) -> str:
        address = {"name": str(uuid4()), "street": "Dam 1", "postal_code": "1012", "city": "A"}
        return f"{self.tenant}/locations/" + self.add(f"{self.tenant}/locations", **address, **body)

    def add_room(
        self, name: str, max_capacity: int = 6, min_capacity: int = 1, location: str = ""
    ) -> str:
        url = f"{location or self.location}/resources"
        room = self.add(url, name=name, min_capacity=min_capacity, max_capacity=max_capacity)
        self.add(f"{self.tenant}/activity_resources", activity_id=self.activity, resource_id=room)
        return room

    def hold(self, hours: float = 12, people: int = 4, **change):
        """Hold a time as a guest, a number of hours after Monday 00:00, from a new IP address."""
        guest = TestClient(self.client.app, client=(str(uuid4()), 1))
        body = {
            "activity_id": self.activity,
            "starts_at": (MONDAY + timedelta(hours=hours)).isoformat(),
            "people": people,
        }
        return guest.post(f"{self.location}/bookings", json=body | change)

    def change(self, booking: str, **change):
        guest = TestClient(self.client.app, client=(str(uuid4()), 1))
        return guest.patch(f"{self.location}/bookings/{booking}", json=change)

    def book(self, hours: float = 12, people: int = 4, **change):
        """Hold a time and fill in the details, unless the time is refused."""
        held = self.hold(hours, people, **change)
        if held.status_code != 201:
            return held
        return self.change(held.json()["id"], name="Ada", email="ada@example.com")

    def sql(self, query: str) -> None:
        """Change the database, such as to let time pass."""
        engine = self.client.app.state.fastendpoints.engine

        async def run() -> None:
            async with engine.begin() as connection:
                await connection.execute(text(query))

        asyncio.run(run())


@pytest.fixture
def site(client, issuer) -> Site:
    return Site(client, issuer.headers(f"owner-{uuid4()}"))
