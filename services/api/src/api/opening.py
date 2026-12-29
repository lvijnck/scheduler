"""When a location is open, from its opening and closing slots."""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from api.generated.models.closing_slot import ClosingSlot
from api.generated.models.location import Location
from api.generated.models.opening_slot import OpeningSlot

WEEK = timedelta(weeks=1)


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
    # Python adds weeks to the local time, so a slot keeps its hours when the clock changes.
    # The results are in UTC, because comparing local times ignores clock changes.
    first_start, first_end = slot.starts_at.astimezone(zone), slot.ends_at.astimezone(zone)
    week = max(0, (starts - slot.ends_at) // WEEK)
    while (start := (first_start + week * WEEK).astimezone(UTC)) <= ends:
        yield start, (first_end + week * WEEK).astimezone(UTC)
        week += 1
