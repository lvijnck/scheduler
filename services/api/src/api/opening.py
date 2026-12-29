"""When a location is open, from its opening and closing slots."""

from collections.abc import Iterator
from datetime import UTC, date, datetime, time, timedelta
from itertools import count
from zoneinfo import ZoneInfo

from api.generated.models.closing_slot import ClosingSlot
from api.generated.models.location import Location
from api.generated.models.opening_slot import OpeningSlot

# shortcut: the same for every activity. Make it a setting when a tenant wants other start times.
STEP = timedelta(minutes=30)
LONGEST_STEP = {
    "daily": timedelta(days=1),
    "weekly": timedelta(weeks=1),
    "monthly": timedelta(days=31),
    "yearly": timedelta(days=366),
}


def is_open(location: Location, starts: datetime, ends: datetime) -> bool:
    """Whether the location is open for the whole period."""
    return any(
        opens <= starts and closes >= ends for opens, closes in open_periods(location, starts, ends)
    )


def start_times(
    location: Location,
    first: date,
    last: date,
    duration: timedelta,
    earliest: datetime,
    latest: datetime,
) -> list[datetime]:
    """When something can start from the first to the last day, in the location's timezone."""
    zone = ZoneInfo(location.timezone.name)
    first = max(first, earliest.astimezone(zone).date())
    last = min(last, latest.astimezone(zone).date())
    if first > last:
        return []

    clock = datetime.combine(first, time())
    midnight = datetime.combine(last, time()) + timedelta(days=1)
    open_for = open_periods(
        location,
        clock.replace(tzinfo=zone).astimezone(UTC),
        midnight.replace(tzinfo=zone).astimezone(UTC) + duration,
    )
    starts = []
    while clock < midnight:
        start = clock.replace(tzinfo=zone).astimezone(UTC)
        local = start.astimezone(zone)
        if (
            local.replace(tzinfo=None) == clock  # not in the hour that the clock skips in spring
            and earliest < start < latest
            and any(opens <= start and closes >= start + duration for opens, closes in open_for)
        ):
            starts.append(local)
        clock += STEP
    return starts


def open_periods(
    location: Location, starts: datetime, ends: datetime
) -> list[tuple[datetime, datetime]]:
    """When the location is open around the given period. Closing slots override opening slots."""
    zone = ZoneInfo(location.timezone.name)
    found: list[tuple[datetime, datetime]] = []
    opening = [p for slot in location.opening_slots for p in periods(slot, zone, starts, ends)]
    for opens, closes in sorted(opening):
        if found and opens <= found[-1][1]:  # periods that touch count as one
            found[-1] = (found[-1][0], max(found[-1][1], closes))
        else:
            found.append((opens, closes))
    for slot in location.closing_slots:
        for closed_from, closed_until in periods(slot, zone, starts, ends):
            parts = [
                part
                for opens, closes in found
                for part in ((opens, min(closes, closed_from)), (max(opens, closed_until), closes))
            ]
            found = [(opens, closes) for opens, closes in parts if opens < closes]
    return found


def periods(
    slot: OpeningSlot | ClosingSlot, zone: ZoneInfo, starts: datetime, ends: datetime
) -> Iterator[tuple[datetime, datetime]]:
    """The start and end of each time that a slot takes place around the given period."""
    if slot.frequency == "once":
        yield slot.starts_at, slot.ends_at
        return
    if slot.starts_at >= ends:
        return
    step = LONGEST_STEP[slot.frequency]
    # A slot that lasts longer than its step never stops, so its exact end does not matter.
    slot_ends = min(slot.ends_at, slot.starts_at + 2 * step)
    first = slot.starts_at.astimezone(zone)
    length = slot_ends.astimezone(zone) - first
    for number in count(max(0, (starts - slot_ends) // step)):  # skips those that are long past
        start = repeat(first, slot.frequency, number)
        if start is None:
            continue
        # In UTC, because comparing local times ignores clock changes.
        if start.astimezone(UTC) >= ends:
            return
        yield start.astimezone(UTC), (start + length).astimezone(UTC)


def repeat(first: datetime, frequency: str, number: int) -> datetime | None:
    """The start of a later time, at the same local hour. None if that date does not exist."""
    if frequency in ("daily", "weekly"):
        return first + number * LONGEST_STEP[frequency]
    months = first.month - 1 + number * (12 if frequency == "yearly" else 1)
    try:
        return first.replace(year=first.year + months // 12, month=months % 12 + 1)
    except ValueError:  # such as 31 April; iCalendar skips these too
        return None
