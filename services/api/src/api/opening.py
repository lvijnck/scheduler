"""When a location is open, from its opening and closing slots."""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from itertools import count
from zoneinfo import ZoneInfo

from api.generated.models.closing_slot import ClosingSlot
from api.generated.models.location import Location
from api.generated.models.opening_slot import OpeningSlot

LONGEST_STEP = {
    "daily": timedelta(days=1),
    "weekly": timedelta(weeks=1),
    "monthly": timedelta(days=31),
    "yearly": timedelta(days=366),
}


def is_open(location: Location, starts: datetime, ends: datetime) -> bool:
    """Whether the location is open for the whole period. Closing slots override opening slots."""
    zone = ZoneInfo(location.timezone.name)
    for slot in location.closing_slots:
        if any(
            opens < ends and closes > starts for opens, closes in periods(slot, zone, starts, ends)
        ):
            return False

    opening = [p for slot in location.opening_slots for p in periods(slot, zone, starts, ends)]
    open_until = starts
    for opens, closes in sorted(opening):  # periods that touch count as one
        if opens <= open_until:
            open_until = max(open_until, closes)
    return open_until >= ends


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
