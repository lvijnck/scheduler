"""The handwritten booking rules; fastendpoints tests the generated parts."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, time, timedelta
from types import SimpleNamespace
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from api.generated.models.closing_day import ClosingDay
from api.generated.models.opening_slot import OpeningSlot
from api.opening import is_open

AMSTERDAM = ZoneInfo("Europe/Amsterdam")
# The Monday after next, at midnight.
MONDAY = datetime.now(AMSTERDAM).replace(hour=0, minute=0, second=0, microsecond=0)
MONDAY += timedelta(days=14 - MONDAY.weekday())


class Site:
    """A location in Amsterdam, open from Monday to Friday evening, with one activity."""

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
        self.activity = self.add(f"{self.tenant}/activities", name="Escape", duration_minutes=60)
        self.add(f"{self.location}/opening_slots",
                 opens_day=1, opens_at="10:00", closes_day=5, closes_at="22:00")  # fmt: skip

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

    def book(self, hours: float = 12, people: int = 4, **change):
        """Book as a guest, a number of hours after Monday 00:00, from a new IP address."""
        guest = TestClient(self.client.app, client=(str(uuid4()), 1))
        body = {
            "activity_id": self.activity,
            "starts_at": (MONDAY + timedelta(hours=hours)).isoformat(),
            "people": people,
            "name": "Ada",
            "email": "ada@example.com",
        }
        return guest.post(f"{self.location}/bookings", json=body | change)


@pytest.fixture
def site(client, issuer) -> Site:
    return Site(client, issuer.headers(f"owner-{uuid4()}"))


def test_guest_gets_the_full_booking(site) -> None:
    room = site.add_room("Room 1")
    response = site.book()
    assert response.status_code == 201, response.text
    booking = response.json()
    assert booking["resource_id"] == room and booking["name"] == "Ada"
    ends = datetime.fromisoformat(booking["ends_at"])
    assert ends == MONDAY + timedelta(hours=13)


def test_identical_rooms_fill_up(site) -> None:
    rooms = {site.add_room(f"Room {i}") for i in (1, 2, 3)}
    assert {site.book().json()["resource_id"] for _ in rooms} == rooms
    assert site.book().status_code == 409
    assert site.book(hours=12.5).status_code == 409  # overlaps
    assert site.book(hours=13).status_code == 201  # starts when the others end
    assert site.book(hours=11).status_code == 201


def test_cancelling_frees_the_room(site) -> None:
    site.add_room("Room 1")
    url = f"{site.location}/bookings/{site.book().json()['id']}"
    assert site.client.delete(url, headers=site.headers).status_code == 204
    assert site.book().status_code == 201


def test_smallest_room_that_fits_is_used_first(site) -> None:
    large, small = site.add_room("A", max_capacity=8), site.add_room("B", max_capacity=4)
    assert site.book(people=5).json()["resource_id"] == large
    assert site.book(people=4).json()["resource_id"] == small


def test_group_can_be_too_small(site) -> None:
    site.add_room("Large", min_capacity=4, max_capacity=8)
    assert site.book(people=3).status_code == 422
    assert site.book(people=4).status_code == 201


def test_only_linked_rooms_at_this_location_are_used(site) -> None:
    here = site.client.get(site.location).json()
    ids = {k: here[k] for k in ("country_id", "timezone_id")}
    site.add_room("Elsewhere", location=site.new_location(**ids))
    site.add(f"{site.location}/resources", name="Not linked", max_capacity=6)
    assert site.book().status_code == 422
    site.add_room("Room 1", max_capacity=4)
    assert site.book(people=5).status_code == 422
    assert site.book(people=4).status_code == 201


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"hours": 9.5}, "not open"),
        ({"hours": 4 * 24 + 21.5}, "not open"),  # ends on Friday at 22:30
        ({"starts_at": "2020-01-06T12:00:00+01:00"}, "within the next year"),
        ({"starts_at": (MONDAY + timedelta(days=364)).isoformat()}, "within the next year"),
        ({"starts_at": "9999-12-31T23:30:00-10:00"}, "within the next year"),
        ({"starts_at": "0001-01-01T00:00:00+10:00"}, "within the next year"),
    ],
    ids=str,
)
def test_refused_times(site, change, message) -> None:
    site.add_room("Room 1")
    response = site.book(**change)
    assert response.status_code == 422 and message in response.json()["detail"]


def test_phone_is_optional(site) -> None:
    site.add_room("Room 1")
    assert site.book().json()["phone"] is None
    assert site.book(hours=14, phone="+31 6 12345678").json()["phone"] == "+31 6 12345678"


def test_closing_day(site) -> None:
    site.add_room("Room 1")
    tuesday = (MONDAY + timedelta(days=1)).date().isoformat()
    site.add(f"{site.location}/closing_days", day=tuesday)
    assert site.book(hours=24 + 12).status_code == 422
    assert site.book(hours=12).status_code == 201


def test_deleting_what_is_booked(site) -> None:
    room = site.add_room("Room 1")
    links = f"{site.tenant}/activity_resources"
    link = site.client.get(links).json()["items"][0]["id"]
    urls = [f"{links}/{link}", f"{site.location}/resources/{room}",
            f"{site.tenant}/activities/{site.activity}"]  # fmt: skip
    booking = site.book().json()["id"]
    for url in urls:
        response = site.client.delete(url, headers=site.headers)
        assert response.status_code == 409 and "upcoming" in response.json()["detail"]
    site.client.delete(f"{site.location}/bookings/{booking}", headers=site.headers)
    for url in urls:
        assert site.client.delete(url, headers=site.headers).status_code == 204


def test_past_bookings_do_not_block_deleting(site, client) -> None:
    room = site.add_room("Room 1")
    url = f"{site.location}/bookings/{site.book().json()['id']}"

    async def move_to_the_past() -> None:
        async with client.app.state.fastendpoints.engine.begin() as connection:
            change = "UPDATE bookings SET ends_at = '2020-01-02' WHERE id = :id"
            await connection.execute(text(change), {"id": url.split("/")[-1]})

    asyncio.run(move_to_the_past())
    deleted = site.client.delete(f"{site.location}/resources/{room}", headers=site.headers)
    assert deleted.status_code == 204
    assert site.client.get(url, headers=site.headers).json()["resource_id"] == room
    assert site.book().status_code == 422  # the room itself can no longer be booked


def test_simultaneous_bookings_get_one_room(site) -> None:
    site.add_room("Room 1")
    with ThreadPoolExecutor(8) as pool:
        statuses = [r.status_code for r in pool.map(lambda _: site.book(), range(8))]
    assert sorted(statuses) == [201] + [409] * 7


def slot(opens_day: int, opens_at: int, closes_day: int, closes_at: int) -> OpeningSlot:
    return OpeningSlot(opens_day=opens_day, opens_at=time(opens_at),
                       closes_day=closes_day, closes_at=time(closes_at))  # fmt: skip


def amsterdam(slots: list[OpeningSlot], *closed: date) -> SimpleNamespace:
    return SimpleNamespace(
        timezone=SimpleNamespace(name="Europe/Amsterdam"),
        opening_slots=slots,
        closing_days=[ClosingDay(day=day) for day in closed],
    )


NIGHT = slot(5, 18, 6, 2)
WEEKEND = slot(5, 18, 7, 20)
AROUND_THE_WEEK = slot(7, 20, 1, 2)
ALWAYS = slot(1, 0, 1, 0)
EACH_DAY = [slot(day, 0, day % 7 + 1, 0) for day in range(1, 8)]


@pytest.mark.parametrize(
    ("slots", "day", "hour", "duration", "expected"),
    [
        ([], 1, 12, 1, False),
        ([NIGHT], 5, 23.5, 1, True),
        ([NIGHT], 6, 1, 1, True),
        ([NIGHT], 6, 1.5, 1, False),
        ([NIGHT], 5, 17.5, 1, False),
        ([WEEKEND], 5, 18, 48, True),
        ([WEEKEND], 5, 18, 51, False),
        ([AROUND_THE_WEEK], 7, 23.5, 1, True),
        ([AROUND_THE_WEEK], 1, 0.5, 1, True),
        ([AROUND_THE_WEEK], 1, 1.5, 1, False),
        ([ALWAYS], 7, 23.5, 1, True),
        ([ALWAYS], 3, 12, 168, True),
        (EACH_DAY, 3, 23.5, 1, True),
        ([slot(1, 9, 1, 12), slot(1, 13, 1, 17)], 1, 11.5, 2, False),  # lunch break
        ([slot(1, 9, 1, 14), slot(1, 13, 1, 17)], 1, 11.5, 3, True),  # overlapping slots
    ],
)
def test_is_open(slots, day, hour, duration, expected) -> None:
    monday = datetime(2027, 1, 11, tzinfo=AMSTERDAM)  # a week without a clock change
    starts = (monday + timedelta(days=day - 1, hours=hour)).astimezone(UTC)
    assert is_open(amsterdam(slots), starts, starts + timedelta(hours=duration)) is expected


@pytest.mark.parametrize(
    ("day", "hour", "duration", "expected"),
    [
        (5, 22, 2, True),  # ends at midnight, when the closing day begins
        (5, 23, 2, False),
        (6, 12, 1, False),
        (7, 0, 1, True),
        (5, 12, 48, False),  # the closing day is in the middle
    ],
)
def test_closed_on_saturday(day, hour, duration, expected) -> None:
    location = amsterdam([ALWAYS], date(2027, 1, 16))
    starts = datetime(2027, 1, 10 + day, hour, tzinfo=AMSTERDAM).astimezone(UTC)
    assert is_open(location, starts, starts + timedelta(hours=duration)) is expected


@pytest.mark.parametrize(
    ("starts", "hours_open"),
    [
        (datetime(2027, 3, 27, 22, tzinfo=AMSTERDAM), 7),  # the clock skips an hour
        (datetime(2027, 10, 30, 22, tzinfo=AMSTERDAM), 9),  # the clock repeats an hour
    ],
)
def test_clock_changes(starts, hours_open) -> None:
    starts, location = starts.astimezone(UTC), amsterdam([slot(6, 22, 7, 6)])
    assert is_open(location, starts, starts + timedelta(hours=hours_open))
    assert not is_open(location, starts, starts + timedelta(hours=hours_open, minutes=1))
