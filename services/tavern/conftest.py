"""Sign-in and dates for the Tavern tests."""

import os
from datetime import UTC, date, datetime, timedelta
from functools import cache

import pytest
import requests


@cache
def sign_in(user: str) -> dict[str, str]:
    """The request headers for a Keycloak test user."""
    login = {"username": f"{user}@example.com", "password": "password"}
    response = requests.post(
        os.environ["TOKEN_URL"],
        data={"grant_type": "password", "client_id": "scheduler-cli", **login},
    )
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture
def monday() -> str:
    """The date of next Monday."""
    today = datetime.now(UTC).date()
    return (today + timedelta(days=7 - today.weekday())).isoformat()


@pytest.fixture
def tuesday(monday: str) -> str:
    """The date of the day after next Monday."""
    return (date.fromisoformat(monday) + timedelta(days=1)).isoformat()


@pytest.fixture
def month(tuesday: str) -> str:
    """The month of that Tuesday."""
    return tuesday[:7]
