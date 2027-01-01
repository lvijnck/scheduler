"""Run the API generated from sample.yaml against a real database."""

import asyncio
import importlib
import os
import sys
import time
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from fastendpoints import FastEndpoints, OIDCAuth
from fastendpoints.generate import render
from fastendpoints.spec import load

# Handwritten code that sample.yaml refers to. It imports a generated model, like real hooks do.
HOOKS = """
from datetime import date, timedelta

from fastapi import HTTPException

from sample_api.models.visit import Visit


async def summarise(db, visit: Visit, item, tag, team) -> None:
    if visit.starts.hour < 6:
        raise HTTPException(422, "Too early")
    assert team.id == visit.team_id
    if visit.starts.hour < 23:  # later, it forgets to fill the field
        visit.summary = f"{item.title} {tag.name if tag else '-'}"


async def free_days(db, item, team, tag, first, code, amount) -> list[date]:
    assert item.team_id == team.id and (tag is None or tag.team_id == team.id)
    if code == "full":
        raise HTTPException(409, "Full")
    return [first + timedelta(days=n) for n in range(amount)]


async def cancel(db, visit: Visit, item, team) -> None:
    assert item.id == visit.item_id and team.id == visit.team_id
    if visit.summary == "Paint keep":
        raise HTTPException(409, "Keep it")
    visit.summary = "Cancelled"


async def people(db, item, team) -> list[dict]:
    return [{"name": item.title, "age": 7, "extra": "not in the YAML"}]


async def finish(db, item, team) -> dict:
    if item.status == "done":
        raise HTTPException(409, "Already done")
    item.status = "done"
    return {"status": item.status, "token": item.token or "-"}


async def team_summary(db, team) -> str:
    return f"Team {team.name}"
"""


@pytest.fixture(scope="module")
def client(new_database, issuer, tmp_path_factory) -> Iterator[TestClient]:
    os.environ["SECRET_FIELDS_KEY"] = Fernet.generate_key().decode()
    root = tmp_path_factory.mktemp("generated")
    for path, content in render(load(Path(__file__).with_name("sample.yaml"))).items():
        (root / "sample_api" / path).parent.mkdir(parents=True, exist_ok=True)
        (root / "sample_api" / path).write_text(content)
    (root / "sample_hooks.py").write_text(HOOKS)
    sys.path.insert(0, str(root))
    package = importlib.import_module("sample_api")
    sys.path.remove(str(root))

    # NullPool: the test client uses a new event loop for every request.
    engine = create_async_engine(new_database("sample"), poolclass=NullPool)

    async def create_tables() -> None:
        async with engine.begin() as connection:
            await connection.run_sync(package.metadata.create_all)

    asyncio.run(create_tables())

    def make_admin(headers: dict[str, str]) -> None:
        async def run() -> None:
            async with engine.begin() as connection:
                await connection.execute(
                    text("UPDATE users SET is_admin = true WHERE email = :email"),
                    {"email": "admin@example.com"},
                )

        client.get("/teams", headers=headers)  # creates the user
        asyncio.run(run())

    app = FastAPI()
    FastEndpoints(engine, OIDCAuth(issuer.url, issuer.audience)).install(app)
    app.include_router(package.router)
    client = TestClient(app)
    client.make_admin = make_admin
    yield client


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


def test_enums_are_postgres_types(client) -> None:
    tables = importlib.import_module("sample_api").metadata.tables
    for table in ("items", "launches"):
        status = tables[table].c.status.type
        assert (status.name, status.enums) == ("status_enum", ["open", "done"])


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


def test_page_size_is_set_in_the_yaml(client, boss) -> None:
    for i in range(101):  # more than fits on a page by default
        name = {"name": f"Paged {i:03}"}
        assert client.post("/countries", json=name, headers=boss).status_code == 201
    page = client.get("/countries").json()
    assert page["size"] == 200 and page["pages"] == 1
    assert len(page["items"]) == page["total"] >= 101
    assert client.get("/countries", params={"size": 2, "page": 2}).json()["page"] == 2
    assert client.get("/countries", params={"size": 250}).status_code == 200
    assert client.get("/countries", params={"size": 251}).status_code == 422


def test_references_and_conflicts(client, items, boss) -> None:
    name = {"name": f"Country {uuid.uuid4()}"}
    country = client.post("/countries", json=name, headers=boss).json()
    assert client.post("/countries", json=name, headers=boss).status_code == 409
    item = client.post(items, json={"title": "Paint", "country_id": country["id"]}).json()
    listed = client.get(items, params={"country_id": country["id"]}, headers=boss).json()
    assert [i["id"] for i in listed["items"]] == [item["id"]]
    in_use = client.delete(f"/countries/{country['id']}", headers=boss)
    assert in_use.status_code == 409


@pytest.fixture
def visitor(client) -> TestClient:
    """A client with its own IP address, so its own rate limit."""
    return TestClient(client.app, client=(str(uuid.uuid4()), 1), raise_server_exceptions=False)


def add_item(client, items: str, tag: str | None = None, headers=None) -> tuple[str, str | None]:
    """The URL of a new item, and the id of a new tag."""
    item = client.post(items, json={"title": "Paint"}).json()["id"]
    if tag:
        tags = items.replace("/items", "/tags")
        tag = client.post(tags, json={"name": tag}, headers=headers).json()["id"]
    return f"{items}/{item}", tag


def test_parent_is_in_the_path(client, visitor, items, boss) -> None:
    (first, _), (second, _) = add_item(client, items), add_item(client, items)
    visit = visitor.post(f"{first}/visits", json={"starts": "2027-01-02T10:00:00Z"})
    assert visit.status_code == 201, visit.text
    visit = visit.json()
    assert visit["item_id"] == first.split("/")[-1] and visit["starts"] == "2027-01-02T10:00:00Z"
    assert client.get(f"{first}/visits", headers=boss).json()["total"] == 1
    assert client.get(f"{second}/visits", headers=boss).json()["total"] == 0
    for method, body in (
        ("GET", None),
        ("PATCH", {"starts": "2027-01-02T11:00:00Z"}),
        ("DELETE", None),
    ):
        wrong = client.request(method, f"{second}/visits/{visit['id']}", json=body, headers=boss)
        assert wrong.status_code == 404
        right = client.request(method, f"{first}/visits/{visit['id']}", json=body, headers=boss)
        assert right.status_code in (200, 204), right.text


def test_list_all_ignores_the_parent(client, visitor, items, boss, issuer) -> None:
    other_boss = issuer.headers(f"other-{uuid.uuid4()}")
    other = client.post("/teams", json={"name": "B"}, headers=other_boss).json()["id"]
    urls = [add_item(client, i)[0] for i in (items, items, f"/teams/{other}/items")]
    later, first, _ = (
        visitor.post(f"{url}/visits", json={"starts": f"2027-01-0{day}T10:00:00Z"}).json()["id"]
        for url, day in zip(urls, (3, 2, 1), strict=True)
    )

    def ids(**params):
        response = client.get(items.replace("/items", "/visits"), params=params, headers=boss)
        return [visit["id"] for visit in response.json()["items"]]

    assert ids() == [first, later]
    assert ids(item_id=urls[0].split("/")[-1]) == [later]
    visits = items.replace("/items", "/visits")
    assert client.get(visits, headers=other_boss).status_code == 404
    assert client.get(visits).status_code == 401


def test_parent_and_references_stay_in_the_scope(client, visitor, items, boss, issuer) -> None:
    other_boss = issuer.headers(f"other-{uuid.uuid4()}")
    other = client.post("/teams", json={"name": "B"}, headers=other_boss).json()["id"]
    mine, tag = add_item(client, items, "red", boss)
    theirs, their_tag = add_item(client, f"/teams/{other}/items", "blue", other_boss)
    their_item = theirs.split("/")[-1]

    through_my_team = f"{items}/{their_item}/visits"
    assert client.get(through_my_team, headers=boss).status_code == 404
    assert visitor.post(through_my_team, json={"starts": "2027-01-02T10:00:00Z"}).status_code == 404
    body = {"starts": "2027-01-02T10:00:00Z", "tag_id": their_tag}
    assert visitor.post(f"{mine}/visits", json=body).status_code == 422
    visit = visitor.post(f"{mine}/visits", json={**body, "tag_id": tag}).json()
    url = f"{mine}/visits/{visit['id']}"
    assert client.patch(url, json={"tag_id": their_tag}, headers=boss).status_code == 422
    links = items.replace("/items", "/item_tags")
    body = {"item_id": their_item, "tag_id": tag}
    assert client.post(links, json=body, headers=boss).status_code == 422


def test_database_refuses_references_across_scopes(client, items, boss, issuer) -> None:
    other_boss = issuer.headers(f"other-{uuid.uuid4()}")
    other = client.post("/teams", json={"name": "B"}, headers=other_boss).json()["id"]
    mine, tag = add_item(client, items, "red", boss)

    async def insert() -> None:
        async with client.app.state.fastendpoints.engine.begin() as connection:
            await connection.execute(
                text(
                    "INSERT INTO item_tags (id, team_id, item_id, tag_id) VALUES (:i, :o, :m, :t)"
                ),
                {"i": uuid.uuid4(), "o": other, "m": mine.split("/")[-1], "t": tag},
            )

    with pytest.raises(IntegrityError, match="foreign key"):
        asyncio.run(insert())


def test_relations_are_returned(client, items, boss) -> None:
    item, tag = add_item(client, items, "red", boss)
    add_item(client, items, "unused", boss)
    assert client.post(items, json={"title": "Paint"}).json()["tags"] == []
    body = {"item_id": item.split("/")[-1], "tag_id": tag}
    links = items.replace("/items", "/item_tags")
    assert client.post(links, json=body, headers=boss).status_code == 201
    changed = client.patch(item, json={"count": 0}, headers=boss).json()
    listed = client.get(items, headers=boss).json()["items"][0]
    for shown in (client.get(item, headers=boss).json(), changed, listed):
        assert [t["name"] for t in shown["tags"]] == ["red"]


def test_direct_relations(client, visitor, items, boss) -> None:
    item, _ = add_item(client, items)
    shown = client.get(item, headers=boss).json()
    assert shown["country"] is None and shown["visits"] == []

    visit = visitor.post(f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z"}).json()
    for _ in range(2):  # also when the reference changes
        name = {"name": f"Country {uuid.uuid4()}"}
        country = client.post("/countries", json=name, headers=boss).json()
        changed = client.patch(item, json={"country_id": country["id"]}, headers=boss).json()
        assert changed["country"] == client.get(item, headers=boss).json()["country"] == country
    assert client.get(items, headers=boss).json()["items"][0]["visits"] == [visit]


def test_soft_delete(client, visitor, items, boss) -> None:
    item, tag = add_item(client, items, "red", boss)
    tags, links = (items.replace("/items", f"/{name}") for name in ("tags", "item_tags"))
    body = {"item_id": item.split("/")[-1], "tag_id": tag}
    assert client.post(links, json=body, headers=boss).status_code == 201
    visit = visitor.post(
        f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z", "tag_id": tag}
    ).json()
    assert client.post(tags, json={"name": "red"}, headers=boss).status_code == 409

    assert client.delete(f"{tags}/{tag}", headers=boss).status_code == 204
    for method in ("GET", "PATCH", "DELETE"):
        response = client.request(method, f"{tags}/{tag}", json={"name": "x"}, headers=boss)
        assert response.status_code == 404
    assert client.get(tags, headers=boss).json()["total"] == 0
    deleted = client.get(tags, params={"deleted": True}, headers=boss).json()["items"]
    assert [(t["id"], t["deleted"]) for t in deleted] == [(tag, True)]
    assert client.get(item, headers=boss).json()["tags"] == []
    refused = visitor.post(f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z", "tag_id": tag})
    assert refused.status_code == 422
    # What referred to it still does, and its name can be used again.
    assert client.get(f"{item}/visits", headers=boss).json()["items"] == [visit]
    assert client.post(tags, json={"name": "red"}, headers=boss).status_code == 201


def test_soft_deleted_rows_leave_relations_and_paths(client, visitor, items, boss) -> None:
    item, _ = add_item(client, items)
    first, second = (
        visitor.post(f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z"}).json()["id"]
        for _ in range(2)
    )
    assert client.delete(f"{item}/visits/{first}", headers=boss).status_code == 204
    assert [v["id"] for v in client.get(item, headers=boss).json()["visits"]] == [second]
    assert client.delete(item, headers=boss).status_code == 204
    for url in (f"{item}/visits", f"{item}/visits/{second}"):
        assert client.get(url, headers=boss).status_code == 404


def test_before_save(client, visitor, items, boss) -> None:
    item, tag = add_item(client, items, "red", boss)
    visit = visitor.post(f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z", "tag_id": tag})
    assert visit.json()["summary"] == "Paint red"
    early = visitor.post(f"{item}/visits", json={"starts": "2027-01-02T05:00:00Z"})
    assert early.status_code == 422 and early.json()["detail"] == "Too early"
    # A function that forgets a field is our bug, not a conflict that the visitor can solve.
    assert (
        visitor.post(f"{item}/visits", json={"starts": "2027-01-02T23:00:00Z"}).status_code == 500
    )
    assert client.get(f"{item}/visits", headers=boss).json()["total"] == 1


def test_before_save_on_update(client, visitor, items, boss) -> None:
    item, tag = add_item(client, items, "red", boss)
    visit = visitor.post(f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z"}).json()
    url = f"{item}/visits/{visit['id']}"
    assert client.patch(url, json={"tag_id": tag}, headers=boss).json()["summary"] == "Paint red"
    # It also gets the rows that this request does not mention.
    later = client.patch(url, json={"starts": "2027-01-02T11:00:00Z"}, headers=boss).json()
    assert later["summary"] == "Paint red"
    early = {"starts": "2027-01-02T05:00:00Z", "tag_id": None}
    assert client.patch(url, json=early, headers=boss).status_code == 422
    assert client.get(url, headers=boss).json() == later


def test_before_delete(client, visitor, items, boss) -> None:
    item, tag = add_item(client, items, "keep", boss)
    body = {"starts": "2027-01-02T10:00:00Z"}
    visit = visitor.post(f"{item}/visits", json=body).json()["id"]
    kept = visitor.post(f"{item}/visits", json={**body, "tag_id": tag}).json()["id"]
    assert client.delete(f"{item}/visits/{visit}", headers=boss).status_code == 204
    assert client.delete(f"{item}/visits/{kept}", headers=boss).status_code == 409
    deleted = client.get(f"{item}/visits", params={"deleted": True}, headers=boss).json()["items"]
    assert [(v["id"], v["summary"]) for v in deleted] == [(visit, "Cancelled")]
    assert client.get(f"{item}/visits/{kept}", headers=boss).status_code == 200


def test_action(client, items, boss) -> None:
    item, _ = add_item(client, items)
    assert client.post(f"{item}/finish").json() == {"status": "done", "token": "-"}
    assert client.get(item, headers=boss).json()["status"] == "done"
    assert client.post(f"{item}/finish").status_code == 409
    assert client.get(f"{item}/finish").status_code == 405
    other = client.post("/teams", json={"name": "Other"}, headers=boss).json()["id"]
    elsewhere = f"/teams/{other}/items/{item.rsplit('/', 1)[1]}/finish"
    assert client.post(elsewhere).status_code == 404


def test_query_returns_objects(client, items, boss) -> None:
    item, _ = add_item(client, items)
    people = client.get(f"{item}/people", headers=boss).json()
    assert people == [{"name": "Paint", "age": 7}]


def test_secret_fields_are_encrypted_and_never_shown(client, items, boss) -> None:
    created = client.post(items, json={"title": "Paint", "token": "s3cret"})
    url = f"{items}/{created.json()['id']}"
    changed = client.patch(url, json={"count": 2}, headers=boss)
    for response in (created, changed, client.get(items, headers=boss)):
        assert response.is_success and "token" not in response.text

    async def stored() -> str:
        engine = client.app.state.fastendpoints.engine
        async with engine.connect() as connection:
            query = text("SELECT token FROM items WHERE id = :id")
            return (await connection.execute(query, {"id": created.json()["id"]})).scalar_one()

    value = asyncio.run(stored())
    assert value and "s3cret" not in value
    assert client.post(f"{url}/finish").json()["token"] == "s3cret"  # the service can read it


def test_query(client, visitor, items, boss) -> None:
    item, tag = add_item(client, items, "red", boss)
    url, params = f"{item}/free_days", {"first": "2027-01-31", "code": "a"}

    def status(**change) -> int:
        return visitor.get(url, params=params | change).status_code

    assert visitor.get(url, params=params).json() == ["2027-01-31", "2027-02-01"]
    assert visitor.get(url, params=params | {"amount": 1, "tag_id": tag}).json() == ["2027-01-31"]
    assert status(code="A1") == status(first="soon") == status(amount=0) == 422
    assert status(code="full") == 409
    assert status(tag_id=str(uuid.uuid4())) == 404

    other = client.post("/teams", json={"name": "Other"}, headers=boss).json()["id"]
    foreign = client.post(f"/teams/{other}/tags", json={"name": "blue"}, headers=boss).json()["id"]
    assert status(tag_id=foreign) == 404
    elsewhere = f"/teams/{other}/items/{item.rsplit('/', 1)[1]}/free_days"
    assert visitor.get(elsewhere, params=params).status_code == 404
    assert client.delete(item, headers=boss).status_code == 204
    assert status() == 404

    assert client.get(f"/teams/{other}/summary", headers=boss).json() == "Team Other"
    assert visitor.get(f"/teams/{other}/summary").status_code == 401


def test_rate_limit(client, visitor, items) -> None:
    item, _ = add_item(client, items)
    statuses = [visitor.post(f"{item}/visits", json={}).status_code for _ in range(3)]
    assert statuses == [422] * 3  # refused requests count too
    response = visitor.post(f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z"})
    assert response.status_code == 429 and 0 < int(response.headers["Retry-After"]) <= 86400
    another = TestClient(client.app, client=(str(uuid.uuid4()), 1))
    assert (
        another.post(f"{item}/visits", json={"starts": "2027-01-02T10:00:00Z"}).status_code == 201
    )


def test_also_create_is_all_or_nothing(client, boss) -> None:
    assert client.post("/launches", json={"name": "first"}, headers=boss).status_code == 201
    # The second one fails, because the extra row's code is unique.
    assert client.post("/launches", json={"name": "second"}, headers=boss).status_code == 409
    assert [i["name"] for i in client.get("/launches").json()["items"]] == ["first"]


def test_user_role_does_not_need_membership(client, items, issuer) -> None:
    team = items.removesuffix("/items")
    assert client.get(team, headers=issuer.headers("stranger")).status_code == 200
    assert client.get(team).status_code == 401
    assert client.get(items, headers=issuer.headers("stranger")).status_code == 404


def test_platform_admin_can_do_everything(client, items, boss, issuer) -> None:
    admin = issuer.headers("platform-admin", email="admin@example.com")
    team = items.removesuffix("/items")
    assert client.get(items, headers=admin).status_code == 404
    client.make_admin(admin)

    item = client.post(items, json={"title": "Paint"}).json()
    assert client.get(items, headers=admin).json()["total"] == 1
    url = f"{items}/{item['id']}"
    assert client.patch(url, json={"count": 9}, headers=admin).status_code == 200
    teams = client.get("/teams", params={"size": 100}, headers=admin).json()["items"]
    assert team.split("/")[-1] in [t["id"] for t in teams]

    name = {"name": f"Country {uuid.uuid4()}"}
    country = client.post("/countries", json=name, headers=boss).json()["id"]
    renamed = {"name": f"Country {uuid.uuid4()}"}
    for headers, status in (({}, 401), (boss, 403), (admin, 200)):
        response = client.patch(f"/countries/{country}", json=renamed, headers=headers)
        assert response.status_code == status


def test_roles_come_from_the_membership(client, items, boss, issuer) -> None:
    team, helper = items.removesuffix("/items"), issuer.headers(f"helper-{uuid.uuid4()}")
    # The helper owns another team, so this also shows that a role only counts in its own team.
    own = client.post("/teams", json={"name": "Own"}, headers=helper).json()["id"]
    helper_id = client.get(f"/teams/{own}/members", headers=helper).json()["items"][0]["user_id"]
    url = f"{items}/{client.post(items, json={'title': 'Paint'}).json()['id']}"

    assert client.get(url, headers=helper).status_code == 404
    body = {"user_id": helper_id, "role": "helper"}
    member = client.post(f"{team}/members", json=body, headers=boss)
    assert member.status_code == 201
    assert client.post(f"{team}/members", json=body, headers=boss).status_code == 409
    assert client.get(url, headers=helper).status_code == 200
    assert client.patch(url, json={"count": 2}, headers=helper).status_code == 403
    assert client.delete(url, headers=helper).status_code == 403
    client.delete(f"{team}/members/{member.json()['id']}", headers=boss)
    assert client.get(url, headers=helper).status_code == 404


def test_scopes_are_isolated(client, items, boss, issuer) -> None:
    other_boss = issuer.headers(f"other-{uuid.uuid4()}")
    other = client.post("/teams", json={"name": "B"}, headers=other_boss).json()["id"]
    row = client.post(f"/teams/{other}/items", json={"title": "Theirs"}).json()["id"]
    # Through the other team's path, and the other team's row through my own path.
    for url in (f"/teams/{other}/items/{row}", f"{items}/{row}"):
        for method, body in (("GET", None), ("PATCH", {"count": 9}), ("DELETE", None)):
            response = client.request(method, url, json=body, headers=boss)
            assert response.status_code == 404, (method, url, response.text)
    assert client.get(items, headers=boss).json()["total"] == 0
    assert client.get(f"/teams/{other}/items", headers=other_boss).json()["total"] == 1
    moved = {"title": "Moved", "team_id": other}
    assert client.post(items, json=moved, headers=boss).status_code == 422


def test_scope_list_shows_only_own_scopes(client, items, boss, issuer) -> None:
    client.post("/teams", json={"name": "B"}, headers=issuer.headers(f"other-{uuid.uuid4()}"))
    listed = client.get("/teams", headers=boss).json()["items"]
    assert [f"/teams/{t['id']}/items" for t in listed] == [items]
    assert client.get("/teams").status_code == 401


def test_parallel_first_requests_create_one_user(client, issuer) -> None:
    headers = issuer.headers(f"parallel-{uuid.uuid4()}")
    with ThreadPoolExecutor(8) as pool:
        responses = list(pool.map(lambda _: client.get("/teams", headers=headers), range(8)))
    assert [r.status_code for r in responses] == [200] * 8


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
