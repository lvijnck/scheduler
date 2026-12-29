"""Who can do what, on a database built by the migrations."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest

LOCATION = {
    "name": "Main hall", "street": "Damrak 1", "postal_code": "1012 LG", "city": "Amsterdam",
    "country": "NL", "timezone": "Europe/Amsterdam", "latitude": 52.37, "longitude": 4.89,
}  # fmt: skip


@pytest.fixture
def make_tenant(client, issuer):
    """Create a tenant with an owner, admin, staff member and location."""

    def make() -> SimpleNamespace:
        headers = {r: issuer.headers(f"{r}-{uuid.uuid4()}") for r in ("owner", "admin", "staff")}
        headers |= {"stranger": issuer.headers(f"stranger-{uuid.uuid4()}"), "visitor": {}}
        tenant = client.post("/tenants", json={"name": "Gym"}, headers=headers["owner"]).json()
        url = f"/tenants/{tenant['id']}"
        members = {}
        for role in ("admin", "staff"):
            body = {"user_id": client.get("/me", headers=headers[role]).json()["id"], "role": role}
            response = client.post(f"{url}/memberships", json=body, headers=headers["owner"])
            assert response.status_code == 201, response.text
            members[role] = f"{url}/memberships/{response.json()['id']}"
        response = client.post(f"{url}/locations", json=LOCATION, headers=headers["owner"])
        assert response.status_code == 201, response.text
        location = f"{url}/locations/{response.json()['id']}"
        return SimpleNamespace(url=url, headers=headers, members=members, location=location)

    return make


@pytest.fixture
def tenant(make_tenant):
    return make_tenant()


ROLES = ("owner", "admin", "staff", "stranger", "visitor")
ACCESS = [
    # method, path, body, status for each role in ROLES
    ("GET", "", None, (200, 200, 200, 404, 401)),
    ("PATCH", "", {"name": "New"}, (200, 403, 403, 404, 401)),
    ("GET", "/memberships", None, (200, 200, 403, 404, 401)),
    ("POST", "/memberships", {"role": "staff"}, (201, 403, 403, 404, 401)),
    ("PATCH", "{member}", {"role": "admin"}, (200, 403, 403, 404, 401)),
    ("DELETE", "{member}", None, (204, 403, 403, 404, 401)),
    ("GET", "/locations", None, (200, 200, 200, 200, 200)),
    ("GET", "{location}", None, (200, 200, 200, 200, 200)),
    ("POST", "/locations", {**LOCATION, "name": "Second"}, (201, 201, 403, 404, 401)),
    ("PATCH", "{location}", {"city": "Utrecht"}, (200, 200, 403, 404, 401)),
    ("DELETE", "{location}", None, (405, 405, 405, 405, 405)),
]


@pytest.mark.parametrize(
    ("method", "path", "body", "role", "status"),
    [(m, p, b, r, s) for m, p, b, statuses in ACCESS for r, s in zip(ROLES, statuses, strict=True)],
)
def test_access(client, tenant, issuer, method, path, body, role, status) -> None:
    if (method, path) == ("POST", "/memberships"):
        new = client.get("/me", headers=issuer.headers(f"new-{uuid.uuid4()}")).json()
        body = {**body, "user_id": new["id"]}
    if path.startswith("{"):
        url = path.format(member=tenant.members["staff"], location=tenant.location)
    else:
        url = tenant.url + path
    response = client.request(method, url, json=body, headers=tenant.headers[role])
    assert response.status_code == status, response.text


def test_creator_becomes_owner_and_sees_only_own_tenants(client, make_tenant) -> None:
    first, second = make_tenant(), make_tenant()
    listed = client.get("/tenants", headers=first.headers["owner"]).json()["items"]
    assert [f"/tenants/{t['id']}" for t in listed] == [first.url]
    members = client.get(f"{first.url}/memberships?role=owner", headers=first.headers["owner"])
    assert members.json()["total"] == 1
    assert client.get("/tenants", headers=second.headers["stranger"]).json()["total"] == 0
    assert client.get("/tenants").status_code == 401


def test_tenants_are_isolated(client, make_tenant) -> None:
    mine, other = make_tenant(), make_tenant()
    owner = mine.headers["owner"]
    location, member = other.location.split("/")[-1], other.members["staff"].split("/")[-1]
    attempts = [
        # through the other tenant's path
        ("GET", other.url, None),
        ("PATCH", other.location, {"city": "Utrecht"}),
        ("DELETE", other.members["staff"], None),
        # the other tenant's rows, through my own path
        ("GET", f"{mine.url}/locations/{location}", None),
        ("PATCH", f"{mine.url}/locations/{location}", {"city": "Utrecht"}),
        ("PATCH", f"{mine.url}/memberships/{member}", {"role": "owner"}),
        ("DELETE", f"{mine.url}/memberships/{member}", None),
    ]
    for method, url, body in attempts:
        response = client.request(method, url, json=body, headers=owner)
        assert response.status_code == 404, (method, url, response.text)
    assert client.get(other.location).json()["city"] == "Amsterdam"
    assert client.get(f"{mine.url}/locations").json()["total"] == 1
    moved = {**LOCATION, "name": "X", "tenant_id": other.url.split("/")[-1]}
    assert client.post(f"{mine.url}/locations", json=moved, headers=owner).status_code == 422


def test_removed_member_loses_access(client, tenant) -> None:
    client.delete(tenant.members["staff"], headers=tenant.headers["owner"])
    assert client.get(tenant.url, headers=tenant.headers["staff"]).status_code == 404


def test_one_role_per_user(client, tenant) -> None:
    user = client.get("/me", headers=tenant.headers["staff"]).json()["id"]
    response = client.post(
        f"{tenant.url}/memberships",
        json={"user_id": user, "role": "owner"},
        headers=tenant.headers["owner"],
    )
    assert response.status_code == 409


@pytest.mark.parametrize(
    "change",
    [
        {"country": "nl"},
        {"country": "NL\n"},
        {"timezone": "Amsterdam"},
        {"latitude": 91},
        {"name": ""},
    ],
    ids=str,
)
def test_invalid_location(client, tenant, change) -> None:
    body = {**LOCATION, "name": "Other", **change}
    response = client.post(f"{tenant.url}/locations", json=body, headers=tenant.headers["owner"])
    assert response.status_code == 422, response.text


def test_me(client, issuer) -> None:
    headers = issuer.headers(f"me-{uuid.uuid4()}", email="me@example.com")
    first, again = (client.get("/me", headers=headers).json() for _ in range(2))
    assert first == again and first["email"] == "me@example.com"
    assert client.get("/me").status_code == 401


def test_parallel_first_requests_create_one_user(client, issuer) -> None:
    headers = issuer.headers(f"parallel-{uuid.uuid4()}")
    with ThreadPoolExecutor(8) as pool:
        responses = list(pool.map(lambda _: client.get("/me", headers=headers), range(8)))
    assert [r.status_code for r in responses] == [200] * 8
    assert len({r.json()["id"] for r in responses}) == 1
