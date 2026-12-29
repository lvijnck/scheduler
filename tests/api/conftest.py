"""Sign-in and test data for the Tavern tests."""

from functools import cache

import pytest
import requests

API = "http://api:8000"
TOKENS = "http://keycloak:8080/realms/scheduler/protocol/openid-connect/token"


@cache
def headers(user: str) -> dict[str, str]:
    """Sign in as a Keycloak test user; `guest` has no account."""
    if user == "guest":
        return {}
    login = {"username": f"{user}@example.com", "password": "password"}
    response = requests.post(
        TOKENS, data={"grant_type": "password", "client_id": "scheduler-cli", **login}
    )
    response.raise_for_status()
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def call(method: str, path: str, user: str, json: dict | None = None) -> dict | list:
    response = requests.request(method, API + path, json=json, headers=headers(user))
    response.raise_for_status()
    return response.json()


@pytest.fixture(scope="session")
def ids() -> dict[str, str]:
    """Ids of the users, the Netherlands and its timezone."""
    users = {u: call("GET", "/me", u)["id"] for u in ("manager", "staff", "visitor")}
    countries = {c["code"]: c["id"] for c in call("GET", "/countries", "guest")["items"]}
    timezones = {t["name"]: t["id"] for t in call("GET", "/timezones", "guest")["items"]}
    return {**users, "country": countries["NL"], "timezone": timezones["Europe/Amsterdam"]}


@pytest.fixture
def tenant(ids) -> dict[str, str]:
    """A new tenant with an owner, manager, staff member and location."""
    path = f"/tenants/{call('POST', '/tenants', 'owner', {'name': 'Gym'})['id']}"
    for role in ("manager", "staff"):
        member = call("POST", f"{path}/memberships", "owner", {"user_id": ids[role], "role": role})
    location = {
        "name": "Main hall",
        "street": "Damrak 1",
        "postal_code": "1012 LG",
        "city": "Amsterdam",
        "country_id": ids["country"],
        "timezone_id": ids["timezone"],
    }
    location = call("POST", f"{path}/locations", "owner", location)
    return {
        "url": API + path,
        "staff_member": f"{API}{path}/memberships/{member['id']}",
        "location": f"{API}{path}/locations/{location['id']}",
        "location_id": location["id"],
    }
