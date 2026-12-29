"""When a location is open, from its weekly opening slots and its closing days."""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from api.generated.models.location import Location

WEEK = timedelta(weeks=1)


def is_open(location: Location, starts: datetime, ends: datetime) -> bool:
    """Whether the location is open for the whole period. Slots that touch count as one."""
    zone = ZoneInfo(location.timezone.name)

    def moment(monday: date, day: int, at: time) -> datetime:
        # In UTC, because Python ignores clock changes when it compares times in one timezone.
        return datetime.combine(monday + timedelta(days=day - 1), at, zone).astimezone(UTC)

    first = starts.astimezone(zone).date()
    last = (ends - timedelta(microseconds=1)).astimezone(zone).date()  # midnight is still that day
    if any(first <= closed.day <= last for closed in location.closing_days):
        return False

    # A slot lasts at most a week, so one that is still open began last week at the earliest.
    monday = first - timedelta(days=first.weekday()) - WEEK
    periods = []
    while monday <= last:
        for slot in location.opening_slots:
            opens = (slot.opens_day, slot.opens_at)
            closes = (slot.closes_day, slot.closes_at)
            closing_week = monday if closes > opens else monday + WEEK
            periods.append((moment(monday, *opens), moment(closing_week, *closes)))
        monday += WEEK

    open_until = starts
    for opens_at, closes_at in sorted(periods):
        if opens_at <= open_until:
            open_until = max(open_until, closes_at)
    return open_until >= ends
