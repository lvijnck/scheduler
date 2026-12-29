"""The rules for new bookings. The generated endpoint calls `schedule` just before saving."""

from collections.abc import Iterable
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlmodel import select

from api.generated.models.activity import Activity
from api.generated.models.booking import Booking
from api.generated.models.location import Location
from api.generated.models.opening_slot import OpeningSlot
from api.generated.models.resource import Resource
from api.generated.models.timezone import Timezone
from fastendpoints.runtime import Database

WEEK = timedelta(weeks=1)


async def schedule(db: Database, booking: Booking, location: Location, activity: Activity) -> None:
    """Set the end and a free resource, or refuse the booking."""
    timezone = await db.get_one(Timezone, location.timezone_id)
    slots = await db.exec(select(OpeningSlot).where(OpeningSlot.location_id == location.id))
    try:
        starts = booking.starts_at.astimezone(UTC)
        ends = starts + timedelta(minutes=activity.duration_minutes)
        if starts <= datetime.now(UTC):
            raise HTTPException(422, "The start must be in the future")
        if not is_open(slots.all(), ZoneInfo(timezone.name), starts, ends):
            raise HTTPException(422, "The location is not open for the whole activity")
    except OverflowError as error:  # around the years 1 and 9999
        raise HTTPException(422, "The start is out of range") from error

    suitable = [
        resource.id
        for resource in activity.resources
        if resource.location_id == location.id and resource.max_people >= booking.people
    ]
    if not suitable:
        raise HTTPException(422, "This activity is not possible here for this many people")

    # The lock makes simultaneous bookings wait for each other, so they see each other's rows.
    # The fixed order prevents deadlocks.
    resources = await db.exec(
        select(Resource)
        .where(Resource.id.in_(suitable))
        .order_by(Resource.max_people, Resource.name, Resource.id)
        .with_for_update()
    )
    candidates = [resource.id for resource in resources]
    overlapping = await db.exec(
        select(Booking.resource_id).where(
            Booking.resource_id.in_(candidates),
            Booking.starts_at < ends,
            Booking.ends_at > starts,
        )
    )
    taken = set(overlapping)
    free = next((id for id in candidates if id not in taken), None)
    if free is None:
        raise HTTPException(409, "Nothing is free at this time")
    booking.resource_id, booking.ends_at = free, ends


def is_open(slots: Iterable[OpeningSlot], zone: ZoneInfo, starts: datetime, ends: datetime) -> bool:
    """Whether the weekly slots cover the whole period. Slots that touch count as one."""

    def moment(monday: date, day: int, at: time) -> datetime:
        # In UTC, because Python ignores clock changes when it compares times in one timezone.
        return datetime.combine(monday + timedelta(days=day - 1), at, zone).astimezone(UTC)

    slots = list(slots)
    first, last = starts.astimezone(zone).date(), ends.astimezone(zone).date()
    # A slot lasts at most a week, so one that is still open began last week at the earliest.
    monday = first - timedelta(days=first.weekday()) - WEEK
    periods = []
    while monday <= last:
        for slot in slots:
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
