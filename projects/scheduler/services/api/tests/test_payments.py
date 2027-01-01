"""Connecting an account and paying, against the fake Mollie."""

from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException

from api import mollie as mollie_api

DETAILS = {"name": "Ada", "email": "ada@example.com"}


class Shop:
    """A site with a room, an activity of 25 euros plus 20 per person, and a Mollie account."""

    def __init__(self, site, mollie: str, code: str = ""):
        self.site, self.mollie, self.client = site, mollie, site.client
        site.add_room("Room 1")
        self.set_price(base_price=25, price_per_person=20)
        self.connections = f"{site.tenant}/payment_connections"
        self.code = code or f"shop-{uuid4()}"
        answer = self.connect()
        assert answer.status_code == 201, answer.text
        self.connection = f"{self.connections}/{answer.json()['id']}"

    def connect(self):
        body = {"code": self.code}
        return self.client.post(self.connections, json=body, headers=self.site.headers)

    def set_price(self, **prices) -> None:
        url = f"{self.site.tenant}/activities/{self.site.activity}"
        assert self.client.patch(url, json=prices, headers=self.site.headers).status_code == 200

    def can_receive(self) -> bool:
        return self.client.get(self.site.tenant).json()["can_receive_payments"]

    def start(self, booking: str):
        return self.client.post(f"{self.site.tenant}/payments", json={"booking_id": booking})

    def order(self, **choice) -> dict:
        """A booking with its details and an open payment. Returns the payment."""
        held = self.site.hold(**choice).json()["id"]
        booking = self.site.change(held, **DETAILS).json()
        assert booking["status"] == "held"
        payment = self.start(held)
        assert payment.status_code == 201, payment.text
        return payment.json()

    def pay(self, payment: dict, status: str = "paid") -> None:
        url = f"{self.mollie}/checkout/{payment['provider_payment_id']}/{status}"
        assert httpx.post(url).status_code == 303

    def check(self, payment: dict):
        return self.client.post(f"{self.site.tenant}/payments/{payment['id']}/check")

    def lost(self) -> list[str]:
        url = f"{self.site.tenant}/payments?lost_booking=true"
        return [p["id"] for p in self.client.get(url, headers=self.site.headers).json()["items"]]

    def statuses(self, payment: dict) -> tuple[str, str]:
        answer = self.check(payment)
        assert answer.status_code == 200, answer.text
        return answer.json()["payment_status"], answer.json()["booking_status"]


@pytest.fixture(autouse=True)
def no_rate_limit(monkeypatch) -> None:
    """These tests start more payments in an hour than one visitor may."""
    monkeypatch.setattr("starlette.requests.Request.client", property(lambda _: Visitor()))


class Visitor:
    def __init__(self):
        self.host = str(uuid4())


@pytest.fixture
def shop(site, mollie) -> Shop:
    return Shop(site, mollie)


def test_connecting(shop) -> None:
    connection = shop.client.get(shop.connections, headers=shop.site.headers).json()["items"][0]
    assert connection["account_name"].startswith("Fake company") and connection["profile_id"]
    assert not {"access_token", "refresh_token", "code"} & connection.keys()
    assert shop.can_receive()
    assert shop.connect().status_code == 409
    assert shop.client.delete(shop.connection, headers=shop.site.headers).status_code == 204
    assert not shop.can_receive()
    assert shop.site.hold().status_code == 422  # it costs money
    shop.code = "wrong"
    assert shop.connect().status_code == 422


def test_choosing_a_profile(site, mollie) -> None:
    shop = Shop(site, mollie, f"two-profiles-{uuid4()}")
    assert not shop.can_receive()
    found = shop.client.get(f"{shop.connection}/profiles", headers=site.headers).json()
    assert [profile["name"] for profile in found] == ["Webshop", "Events"]

    def choose(id: str | None) -> int:
        body = {"profile_id": id}
        return shop.client.patch(shop.connection, json=body, headers=site.headers).status_code

    assert choose("pfl_of_someone_else") == choose(None) == 422
    assert not shop.can_receive()
    assert choose(found[1]["id"]) == 200 and shop.can_receive()
    shop.order()


def test_paying_confirms_the_booking(shop) -> None:
    payment = shop.order(people=3)
    assert payment["amount_cents"] == 8500 and payment["payment_status"] == "open"
    assert shop.statuses(payment) == ("open", "held")
    shop.pay(payment)
    assert shop.statuses(payment) == shop.statuses(payment) == ("paid", "confirmed")
    assert shop.site.hold().status_code == 409
    booking = f"{shop.site.location}/bookings/{payment['booking_id']}"
    shown = shop.client.get(booking, headers=shop.site.headers).json()
    assert shown["payments"][0]["id"] == payment["id"] and shown["held_until"] is None


@pytest.mark.parametrize("status", ["failed", "canceled", "expired"])
def test_a_failed_payment_frees_the_time(shop, status) -> None:
    payment = shop.order()
    shop.pay(payment, status)
    assert shop.site.hold().status_code == 409
    assert shop.statuses(payment) == (status, "cancelled")
    assert shop.site.change(payment["booking_id"], **DETAILS).status_code == 410
    assert shop.site.hold().status_code == 201


def test_paying_too_late(shop) -> None:
    lucky, unlucky = shop.order(hours=12), shop.order(hours=14)
    shop.site.sql("UPDATE bookings SET held_until = now() WHERE held_until IS NOT NULL")
    other = shop.order(hours=14)
    for payment in (lucky, unlucky, other):
        shop.pay(payment)
    assert shop.statuses(lucky) == ("paid", "confirmed")
    assert shop.statuses(other) == ("paid", "confirmed")
    assert shop.statuses(unlucky) == ("paid", "expired")
    assert shop.lost() == [unlucky["id"]]


def test_staff_cancel_while_the_guest_pays(shop) -> None:
    payment = shop.order()
    url = f"{shop.site.location}/bookings/{payment['booking_id']}"
    assert shop.client.delete(url, headers=shop.site.headers).status_code == 204
    shop.pay(payment)
    assert shop.statuses(payment) == ("paid", "cancelled")
    assert shop.lost() == [payment["id"]]


def test_staff_cancel_a_paid_booking(shop) -> None:
    payment = shop.order()
    shop.pay(payment)
    assert shop.statuses(payment) == ("paid", "confirmed") and shop.lost() == []
    url = f"{shop.site.location}/bookings/{payment['booking_id']}"
    assert shop.client.delete(url, headers=shop.site.headers).status_code == 204
    assert shop.lost() == [payment["id"]]


def test_what_can_change_while_paying(shop) -> None:
    payment = shop.order()
    booking = payment["booking_id"]
    assert shop.site.change(booking, people=2).status_code == 410
    same = shop.site.change(booking, people=4, **DETAILS).json()
    assert same["payments"][0]["checkout_url"] == payment["checkout_url"]
    assert shop.start(booking).status_code == 409


def test_only_a_complete_booking_can_be_paid(shop) -> None:
    held = shop.site.hold().json()["id"]
    assert shop.start(held).status_code == 409
    shop.set_price(base_price=0, price_per_person=0)
    free = shop.site.hold(hours=15).json()["id"]
    assert shop.site.change(free, **DETAILS).json()["status"] == "confirmed"
    assert shop.start(free).status_code == 409
    shop.set_price(base_price=None, price_per_person=None)
    assert "no price" in shop.site.hold(hours=17).json()["detail"]


def test_the_guest_pays_the_price_that_they_saw(shop) -> None:
    shop.set_price(base_price=None, price_per_person=10.1)
    held = shop.site.hold(people=3).json()
    assert held["price"] == 30.3  # 10.1 * 3 is 30.299999999999997
    shop.set_price(price_per_person=50)
    assert shop.site.change(held["id"], **DETAILS).json()["price"] == 30.3
    assert shop.start(held["id"]).json()["amount_cents"] == 3030


def test_simultaneous_requests(shop) -> None:
    held = shop.site.hold().json()["id"]
    shop.site.change(held, **DETAILS)
    with ThreadPoolExecutor(6) as pool:
        started = list(pool.map(lambda _: shop.start(held), range(6)))
        assert sorted(answer.status_code for answer in started) == [201] + [409] * 5
        payment = next(a.json() for a in started if a.status_code == 201)
        shop.pay(payment)
        assert set(pool.map(lambda _: shop.statuses(payment), range(6))) == {("paid", "confirmed")}


def test_an_old_token_is_renewed(shop) -> None:
    payment = shop.order()
    expire = "UPDATE payment_connections SET access_token_expires_at = now()"
    stored = "access_token_expires_at > now() + interval '50 minutes'"
    shop.site.sql(f"{expire} WHERE tenant_id = '{payment['tenant_id']}'")
    with ThreadPoolExecutor(4) as pool:
        assert set(pool.map(lambda _: shop.statuses(payment), range(4))) == {("open", "held")}
    # Dividing by zero fails if it was not stored.
    shop.site.sql(f"SELECT 1 / count(*) FROM payment_connections WHERE {stored} "
                  f"AND tenant_id = '{payment['tenant_id']}'")  # fmt: skip


def test_the_owner_revokes_us_at_mollie(shop) -> None:
    payment = shop.order()
    body = {"token": f"refresh_{shop.code}"}
    httpx.request("DELETE", f"{shop.mollie}/oauth2/tokens", json=body).raise_for_status()
    assert shop.check(payment).status_code == 503
    connection = shop.client.get(shop.connections, headers=shop.site.headers).json()["items"][0]
    assert connection["broken"] and not shop.can_receive()
    # Connecting again repairs it.
    assert shop.client.delete(shop.connection, headers=shop.site.headers).status_code == 204
    assert shop.connect().status_code == 201 and shop.can_receive()
    shop.pay(payment)
    assert shop.statuses(payment) == ("paid", "confirmed")


def test_mollie_is_down(shop, monkeypatch) -> None:
    held = shop.site.hold().json()["id"]
    shop.site.change(held, **DETAILS)
    with monkeypatch.context() as patch:
        patch.setenv("MOLLIE_API_URL", "http://127.0.0.1:9")
        assert shop.start(held).status_code == 503
    assert shop.can_receive()
    assert shop.start(held).status_code == 201  # the time is still held


def test_the_answer_of_mollie_gets_lost(shop, monkeypatch) -> None:
    held = shop.site.hold().json()["id"]
    shop.site.change(held, **DETAILS)
    create = mollie_api.create_payment

    async def lose_answer(*args, **kwargs):
        await create(*args, **kwargs)
        raise HTTPException(503)

    with monkeypatch.context() as patch:
        patch.setattr(mollie_api, "create_payment", lose_answer)
        assert shop.start(held).status_code == 503
    payment = shop.start(held).json()
    # Mollie gives the first payment again, so that one has to lead back to this payment.
    url = f"{shop.mollie}/checkout/{payment['provider_payment_id']}/paid"
    assert httpx.post(url).headers["location"].endswith(payment["id"])
    assert shop.statuses(payment) == ("paid", "confirmed")


def test_tenants_stay_apart(site, mollie, client, issuer) -> None:
    mine = Shop(site, mollie)
    other = Shop(type(site)(client, issuer.headers(f"owner-{uuid4()}")), mollie)
    payment = mine.order()
    assert other.check(payment).status_code == 404
    assert other.start(payment["booking_id"]).status_code == 422
    url = f"{mine.connections}/{other.connection.rsplit('/', 1)[1]}"
    for method, body in (("DELETE", None), ("PATCH", {"profile_id": "x"})):
        answer = client.request(method, url, json=body, headers=site.headers)
        assert answer.status_code == 404


def test_disconnecting_leaves_another_tenant_with_the_same_account_alone(
    site, mollie, client, issuer
) -> None:
    mine = Shop(site, mollie)
    other = Shop(type(site)(client, issuer.headers(f"owner-{uuid4()}")), mollie, mine.code)
    assert client.delete(mine.connection, headers=site.headers).status_code == 204
    other.order()
    refresh = client.post(f"{other.connection}/refresh", headers=other.site.headers)
    assert refresh.json() is True


def test_settings_are_required(monkeypatch) -> None:
    from fastapi.testclient import TestClient

    from api.main import app

    monkeypatch.delenv("SECRET_FIELDS_KEY", raising=False)
    with pytest.raises(RuntimeError, match="SECRET_FIELDS_KEY"), TestClient(app):
        pass
