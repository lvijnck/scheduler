"""Run the API generated from sample.yaml against a real database."""

import asyncio
import importlib
import sys
import time
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from fastendpoints import FastEndpoints, OIDCAuth
from fastendpoints.generate import render
from fastendpoints.spec import load


@pytest.fixture(scope="module")
def client(new_database, issuer, tmp_path_factory) -> Iterator[TestClient]:
    root = tmp_path_factory.mktemp("generated")
    for path, content in render(load(Path(__file__).with_name("sample.yaml"))).items():
        (root / "sample_api" / path).parent.mkdir(parents=True, exist_ok=True)
        (root / "sample_api" / path).write_text(content)
    sys.path.insert(0, str(root))
    package = importlib.import_module("sample_api")
    sys.path.remove(str(root))

    # NullPool: the test client uses a new event loop for every request.
    engine = create_async_engine(new_database("sample"), poolclass=NullPool)

    async def create_tables() -> None:
        async with engine.begin() as connection:
            await connection.run_sync(package.metadata.create_all)

    asyncio.run(create_tables())
    app = FastAPI()
    FastEndpoints(engine, OIDCAuth(issuer.url, issuer.audience)).install(app)
    app.include_router(package.router)
    yield TestClient(app)


@pytest.fixture
def boss(issuer) -> dict[str, str]:
    return issuer.headers(f"boss-{uuid.uuid4()}")


@pytest.fixture
def items(client, boss) -> str:
    team = client.post("/teams", json={"name": "A"}, headers=boss).json()
    return f"/teams/{team['id']}/items"


def test_create_uses_defaults_and_hides_fields(client, items) -> None:
    response = client.post(items, json={"title": "Paint", "secret": "x"})
    assert response.status_code == 201, response.text
    item = response.json()
    assert item["status"] == "open" and item["count"] == 1 and item["urgent"] is False
    assert item["created_at"] and item["last_updated_at"]
    assert "secret" not in item


def test_all_types_round_trip(client, items, boss) -> None:
    sent = {
        "title": "Paint", "status": "done", "count": 3, "price": "9.99", "ratio": 0.5,
        "urgent": True, "day": "2027-01-02", "due_at": "2027-01-02T10:00:00+02:00",
        "zone": "Europe/Amsterdam",
    }  # fmt: skip
    item = client.post(items, json=sent).json()
    item = client.get(f"{items}/{item['id']}", headers=boss).json()
    assert item.pop("due_at").replace("+00:00", "Z") == "2027-01-02T08:00:00Z"
    del sent["due_at"]
    assert sent.items() <= item.items()


@pytest.mark.parametrize(
    "change",
    [
        {"title": "x"},
        {"title": "x" * 21},
        {"title": "nul\0"},
        {"title": None},
        {"count": -1},
        {"count": 2**63},
        {"price": 0.1},
        {"due_at": "2027-01-02T10:00:00"},
        {"zone": "Mars/Base"},
        {"status": "closed"},
        {"id": str(uuid.uuid4())},
        {"team_id": str(uuid.uuid4())},
        {"country_id": str(uuid.uuid4())},
    ],
    ids=str,
)
def test_invalid_input(client, items, change) -> None:
    response = client.post(items, json={"title": "Paint", **change})
    assert response.status_code == 422, response.text


def test_nan_is_refused(client, items) -> None:
    body = '{"title": "Paint", "ratio": NaN}'
    assert client.post(items, content=body).status_code == 422


def test_update_changes_only_sent_fields(client, items, boss) -> None:
    item = client.post(items, json={"title": "Paint", "count": 5, "price": 2}).json()
    url = f"{items}/{item['id']}"
    changed = client.patch(url, json={"price": None}, headers=boss).json()
    assert changed["price"] is None and changed["count"] == 5 and changed["title"] == "Paint"
    assert changed["last_updated_at"] > item["last_updated_at"]
    assert changed["created_at"] == item["created_at"]
    assert client.patch(url, json={"title": None}, headers=boss).status_code == 422
    assert client.patch(url, json={"status": "done"}, headers=boss).status_code == 422
    unknown = {"country_id": str(uuid.uuid4())}
    assert client.patch(url, json=unknown, headers=boss).status_code == 422


def test_delete(client, items, boss) -> None:
    url = f"{items}/{client.post(items, json={'title': 'Paint'}).json()['id']}"
    assert client.delete(url, headers=boss).status_code == 204
    assert client.get(url, headers=boss).status_code == 404
    assert client.delete(url, headers=boss).status_code == 404


def test_list_pages_filters_and_sorts(client, items, boss) -> None:
    for count in (2, 3, 1):
        client.post(items, json={"title": "Paint", "count": count, "urgent": count > 1})

    def get(**params):
        response = client.get(items, params=params, headers=boss)
        assert response.status_code == 200, response.text
        return response.json()

    assert [i["count"] for i in get()["items"]] == [1, 2, 3]
    assert [i["count"] for i in get(sort="-count")["items"]] == [3, 2, 1]
    assert [i["count"] for i in get(sort="created_at")["items"]] == [2, 3, 1]
    page = get(page=2, size=2)
    assert [i["count"] for i in page["items"]] == [3]
    assert page["total"] == 3 and page["pages"] == 2
    assert get(urgent=True)["total"] == 2
    assert get(status="done")["total"] == 0
    assert client.get(items, params={"sort": "title"}, headers=boss).status_code == 422
    assert client.get(items, params={"size": 101}, headers=boss).status_code == 422


def test_references_and_conflicts(client, items, boss) -> None:
    name = {"name": f"Country {uuid.uuid4()}"}
    country = client.post("/countries", json=name, headers=boss).json()
    assert client.post("/countries", json=name, headers=boss).status_code == 409
    item = client.post(items, json={"title": "Paint", "country_id": country["id"]}).json()
    listed = client.get(items, params={"country_id": country["id"]}, headers=boss).json()
    assert [i["id"] for i in listed["items"]] == [item["id"]]
    in_use = client.delete(f"/countries/{country['id']}", headers=boss)
    assert in_use.status_code == 409


def test_also_create_is_all_or_nothing(client, boss) -> None:
    assert client.post("/launches", json={"name": "first"}, headers=boss).status_code == 201
    # The second one fails, because the extra row's code is unique.
    assert client.post("/launches", json={"name": "second"}, headers=boss).status_code == 409
    assert [i["name"] for i in client.get("/launches").json()["items"]] == ["first"]


def test_authenticated_does_not_need_membership(client, items, issuer) -> None:
    team = items.removesuffix("/items")
    assert client.get(team, headers=issuer.headers("stranger")).status_code == 200
    assert client.get(team).status_code == 401
    assert client.get(items, headers=issuer.headers("stranger")).status_code == 404


def test_access_is_checked_before_the_body(client, issuer) -> None:
    assert client.post("/teams", json={"wrong": 1}).status_code == 401


def test_on_delete_cascade_removes_memberships(client, items, boss) -> None:
    team = items.removesuffix("/items")
    assert client.delete(team, headers=boss).status_code == 204
    assert client.get("/teams", headers=boss).json()["total"] == 0


@pytest.mark.parametrize(
    "claims",
    [
        {"exp": time.time() - 60},
        {"exp": None},
        {"iss": "https://other.example"},
        {"aud": "other-api"},
        {"aud": None},
        {"sub": ""},
        {"key": ec.generate_private_key(ec.SECP256R1())},
        {"key": "guessable-secret-that-is-long-enough", "algorithm": "HS256"},
        {"key": "", "algorithm": "none"},
    ],
    ids=["expired", "no-exp", "issuer", "audience", "no-aud", "no-sub", "key", "hs256", "none"],
)
def test_bad_token(client, issuer, claims) -> None:
    claims = {"sub": "someone", **claims}
    sub = claims.pop("sub")
    if claims.get("algorithm") == "none":
        import jwt

        token = jwt.encode(jwt.decode(issuer.token(sub), options={"verify_signature": False}),
                           None, "none", headers={"kid": "test"})  # fmt: skip
    else:
        token = issuer.token(sub, **claims)
    response = client.get("/teams", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401, response.text
    assert client.get("/teams", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_discovery_url_does_not_change_the_expected_issuer(issuer) -> None:
    url = f"{issuer.url}/.well-known/openid-configuration"
    auth = OIDCAuth(issuer.url, issuer.audience, discovery_url=url)
    assert auth.verify(issuer.token("someone"))["sub"] == "someone"
    with pytest.raises(ValueError, match="provider reports issuer"):
        OIDCAuth("https://other.example", issuer.audience, discovery_url=url).verify("x")


def test_openapi_describes_the_api(client) -> None:
    schema = client.get("/openapi.json").json()
    title = schema["components"]["schemas"]["ItemCreate"]["properties"]["title"]
    assert title["minLength"] == 2 and title["maxLength"] == 20
    parameters = schema["paths"]["/teams/{team_id}/items"]["get"]["parameters"]
    assert {"team_id", "page", "size", "status", "sort"} <= {p["name"] for p in parameters}
