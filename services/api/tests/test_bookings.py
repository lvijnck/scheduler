"""The handwritten booking rules; fastendpoints tests the generated parts."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from api.generated.models.closing_slot import ClosingSlot
from api.generated.models.opening_slot import OpeningSlot
from api.opening import is_open, start_times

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
        ({"starts_at": "2020-01-06T12:00:00+01:00"}, "within the next 365 days"),
        ({"starts_at": (MONDAY + timedelta(days=364)).isoformat()}, "within the next 365 days"),
        ({"starts_at": "9999-12-31T23:30:00-10:00"}, "within the next 365 days"),
        ({"starts_at": "0001-01-01T00:00:00+10:00"}, "within the next 365 days"),
    ],
    ids=str,
)
def test_refused_times(site, change, message) -> None:
    site.add_room("Room 1")
    response = site.book(**change)
    assert response.status_code == 422 and message in response.json()["detail"]


def test_tenant_sets_how_far_ahead(site) -> None:
    site.add_room("Room 1")
    for days, status in ((1, 422), (30, 201)):
        change = {"max_days_ahead": days}
        assert site.client.patch(site.tenant, json=change, headers=site.headers).status_code == 200
        assert site.book().status_code == status


def test_booking_keeps_its_price(site) -> None:
    for i in range(4):
        site.add_room(f"Room {i}")
    activity = f"{site.tenant}/activities/{site.activity}"
    assert site.book().json()["price"] is None
    bookings = []
    # 10.1 * 3 is 30.299999999999997
    for prices, total in (
        ({"price_per_person": 10.1}, 30.3),
        ({"base_price": 25, "price_per_person": 20}, 85),
        ({"price_per_person": None}, 25),
    ):
        change = site.client.patch(activity, json=prices, headers=site.headers)
        assert change.status_code == 200
        bookings.append((site.book(people=3).json()["id"], total))
    for booking, total in bookings:
        url = f"{site.location}/bookings/{booking}"
        assert site.client.get(url, headers=site.headers).json()["price"] == total


def test_phone_is_optional(site) -> None:
    site.add_room("Room 1")
    assert site.book().json()["phone"] is None
    assert site.book(hours=14, phone="+31 6 12345678").json()["phone"] == "+31 6 12345678"


def test_closing_slot(site) -> None:
    site.add_room("Room 1")
    starts, ends = ((MONDAY + timedelta(hours=h)).isoformat() for h in (12, 15))
    site.add(f"{site.location}/closing_slots", starts_at=starts, ends_at=ends)
    assert site.book(hours=11.5).status_code == 422
    assert site.book(hours=11).status_code == site.book(hours=15).status_code == 201


def test_available_days_and_start_times(site) -> None:
    def get(what: str, **params) -> list[str]:
        params = {"activity_id": site.activity} | params
        response = site.client.get(f"{site.location}/{what}", params=params)
        assert response.status_code == 200, response.text
        return response.json()

    monday, tuesday, saturday = ((MONDAY + timedelta(days=d)).date().isoformat() for d in (0, 1, 5))
    assert get("start_times", day=monday) == []  # no room yet
    site.add_room("Room 1")
    starts, ends = ((MONDAY + timedelta(hours=h)).isoformat() for h in (24, 48))
    site.add(f"{site.location}/closing_slots", starts_at=starts, ends_at=ends)

    for day, bookable in ((monday, True), (tuesday, False), (saturday, False)):
        assert (day in get("available_days", month=day[:7])) is bookable
        assert bool(get("start_times", day=day)) is bookable
    times = get("start_times", day=monday)
    assert datetime.fromisoformat(times[0]) == MONDAY + timedelta(hours=10)
    assert site.book(starts_at=times[0]).status_code == 201
    for day in ("0001-01-01", "9999-12-31"):
        assert get("start_times", day=day) == []

    url = f"{site.location}/start_times"
    unknown = {"activity_id": str(uuid4()), "day": monday}
    assert site.client.get(url, params=unknown).status_code == 404


def test_repeating_closing_slot(site) -> None:
    site.add_room("Room 1")
    noon = MONDAY - timedelta(weeks=1) + timedelta(hours=12)
    body = {"starts_at": noon.isoformat(), "ends_at": (noon + timedelta(hours=1)).isoformat()}
    slots = f"{site.location}/closing_slots"
    slot = site.add(slots, **body, frequency="daily")  # a lunch break
    assert [site.book(hours=day * 24 + 12).status_code for day in range(3)] == [422] * 3
    assert site.book(hours=13).status_code == 201
    change = {"frequency": "once"}
    changed = site.client.patch(f"{slots}/{slot}", json=change, headers=site.headers)
    assert changed.json()["frequency"] == "once"
    assert site.book(hours=12).status_code == 201
    wrong = site.client.post(slots, json=body | {"frequency": "hourly"}, headers=site.headers)
    assert wrong.status_code == 422


def test_link_with_bookings_cannot_be_removed(site) -> None:
    site.add_room("Room 1")
    links = f"{site.tenant}/activity_resources"
    link = f"{links}/{site.client.get(links).json()['items'][0]['id']}"
    booking = f"{site.location}/bookings/{site.book().json()['id']}"
    assert site.client.delete(link, headers=site.headers).status_code == 409
    assert site.client.delete(booking, headers=site.headers).status_code == 204
    assert site.client.delete(link, headers=site.headers).status_code == 204


def test_bookings_survive_deleting_the_room_and_activity(site) -> None:
    room = site.add_room("Room 1")
    booking = site.book().json()
    for url in (f"{site.location}/resources/{room}", f"{site.tenant}/activities/{site.activity}"):
        assert site.client.delete(url, headers=site.headers).status_code == 204
        assert site.book(hours=15).status_code == 422
    url = f"{site.location}/bookings/{booking['id']}"
    assert site.client.get(url, headers=site.headers).json() == booking


def test_simultaneous_bookings_get_one_room(site) -> None:
    site.add_room("Room 1")
    with ThreadPoolExecutor(8) as pool:
        statuses = [r.status_code for r in pool.map(lambda _: site.book(), range(8))]
    assert sorted(statuses) == [201] + [409] * 7


def slot(opens_day: int, opens_at: int, closes_day: int, closes_at: int) -> OpeningSlot:
    """A weekly slot that first took place in July 2026, before the clock changed."""
    monday = datetime(2026, 7, 6, tzinfo=AMSTERDAM)
    opens = monday + timedelta(days=opens_day - 1, hours=opens_at)
    closes = monday + timedelta(days=closes_day - 1, hours=closes_at)
    if closes <= opens:
        closes += timedelta(weeks=1)
    return OpeningSlot(starts_at=opens.astimezone(UTC), ends_at=closes.astimezone(UTC))


def amsterdam(slots: list[OpeningSlot], *closed: ClosingSlot) -> SimpleNamespace:
    return SimpleNamespace(
        timezone=SimpleNamespace(name="Europe/Amsterdam"),
        opening_slots=slots,
        closing_slots=closed,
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
    ("hour", "duration", "expected"),
    [(11, 1, True), (11, 2, False), (13, 1, False), (11, 6, False), (15, 1, False), (16, 1, True)],
)
def test_closing_slot_wins_from_opening_slot(hour, duration, expected) -> None:
    noon, four = (datetime(2027, 1, 13, h, tzinfo=AMSTERDAM) for h in (12, 16))
    location = amsterdam([ALWAYS], ClosingSlot(starts_at=noon, ends_at=four))
    starts = datetime(2027, 1, 13, hour, tzinfo=AMSTERDAM)
    assert is_open(location, starts, starts + timedelta(hours=duration)) is expected
    starts += timedelta(weeks=1)  # a closing slot does not repeat
    assert is_open(location, starts, starts + timedelta(hours=duration))


def at(*date_and_hour: int) -> datetime:
    return datetime(*date_and_hour, tzinfo=AMSTERDAM).astimezone(UTC)


@pytest.mark.parametrize(
    ("frequency", "first", "hours", "starts", "expected"),
    [
        ("once", at(2026, 7, 6, 18), 4, at(2026, 7, 6, 18), True),
        ("once", at(2026, 7, 6, 18), 4, at(2026, 7, 7, 18), False),
        ("daily", at(2026, 7, 6, 18), 4, at(2027, 1, 13, 18), True),
        ("daily", at(2026, 7, 6, 18), 4, at(2027, 1, 13, 17), False),
        ("weekly", at(2026, 7, 6, 18), 4, at(2027, 1, 11, 21), True),
        ("weekly", at(2026, 7, 6, 18), 4, at(2027, 1, 12, 18), False),
        ("monthly", at(2026, 7, 6, 18), 4, at(2027, 1, 6, 18), True),
        ("monthly", at(2026, 7, 6, 18), 4, at(2027, 1, 7, 18), False),
        ("monthly", at(2026, 1, 31, 18), 4, at(2027, 3, 31, 18), True),
        ("monthly", at(2026, 1, 31, 18), 4, at(2027, 3, 3, 18), False),  # no 31 February
        ("yearly", at(2020, 12, 24, 18), 60, at(2026, 12, 26, 12), True),
        ("yearly", at(2020, 12, 24, 18), 60, at(2026, 12, 23, 18), False),
        ("yearly", at(2024, 2, 29, 9), 8, at(2028, 2, 29, 9), True),
        ("yearly", at(2024, 2, 29, 9), 8, at(2027, 3, 1, 9), False),
        ("daily", at(2026, 7, 6, 18), 24 * 365 * 7900, at(2027, 1, 13, 3), True),  # never stops
    ],
)
def test_frequency(frequency, first, hours, starts, expected) -> None:
    slot = {"starts_at": first, "ends_at": first + timedelta(hours=hours), "frequency": frequency}
    ends = starts + timedelta(hours=1)
    assert is_open(amsterdam([OpeningSlot(**slot)]), starts, ends) is expected
    assert is_open(amsterdam([ALWAYS], ClosingSlot(**slot)), starts, ends) is not expected


def test_opening_slot_applies_from_its_first_date() -> None:
    first = NIGHT.starts_at
    assert is_open(amsterdam([NIGHT]), first, first + timedelta(hours=1))
    earlier = first - timedelta(weeks=1)
    assert not is_open(amsterdam([NIGHT]), earlier, earlier + timedelta(hours=1))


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


NEW_YEAR = at(2027, 1, 1)


def times(location, day: date, minutes: int, earliest=NEW_YEAR, days=365) -> list[str]:
    latest = earliest + timedelta(days=days)
    found = start_times(location, day, day, timedelta(minutes=minutes), earliest, latest)
    assert all(start.date() == day for start in found)
    return [f"{start:%H:%M}" for start in found]


JANUARY_4 = date(2027, 1, 4)  # a Monday


def test_start_times_fit_before_closing_time() -> None:
    location = amsterdam([slot(1, 9, 1, 11)])
    assert times(location, JANUARY_4, 90) == ["09:00", "09:30"]
    assert times(location, date(2027, 1, 5), 90) == []
    assert times(location, date(2027, 7, 5), 90) == ["09:00", "09:30"]  # also in summer


def test_start_times_past_midnight() -> None:
    location = amsterdam([slot(7, 22, 1, 0), slot(1, 0, 1, 1)])
    assert times(location, date(2027, 1, 3), 120) == ["22:00", "22:30", "23:00"]
    assert times(location, JANUARY_4, 60) == ["00:00"]


def test_start_times_around_a_closing_slot() -> None:
    lunch = ClosingSlot(starts_at=at(2027, 1, 4, 10), ends_at=at(2027, 1, 4, 11))
    location = amsterdam([slot(1, 9, 1, 12)], lunch)
    assert times(location, JANUARY_4, 30) == ["09:00", "09:30", "11:00", "11:30"]
    assert times(location, JANUARY_4, 30, earliest=at(2027, 1, 4, 11)) == ["11:30"]


def test_start_times_stop_at_the_limit() -> None:
    one = at(2027, 1, 1, 1)
    assert len(times(amsterdam([ALWAYS]), JANUARY_4, 60, one, days=4)) == 48
    assert times(amsterdam([ALWAYS]), JANUARY_4, 60, one, days=3) == ["00:00", "00:30"]


@pytest.mark.parametrize(("day", "amount"), [(date(2027, 3, 28), 46), (date(2027, 10, 31), 48)])
def test_start_times_when_the_clock_changes(day, amount) -> None:
    found = times(amsterdam([ALWAYS]), day, 30)
    assert len(found) == len(set(found)) == amount
