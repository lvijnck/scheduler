"""Sign-in for the Tavern tests."""

import os
from functools import cache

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
