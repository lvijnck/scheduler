"""The rules for bookings. Generated endpoints call these functions, as set in api.yaml."""

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlmodel import select

from api.generated.models.activity import Activity
from api.generated.models.activity_resource import ActivityResource
from api.generated.models.booking import Booking
from api.generated.models.location import Location
from api.generated.models.resource import Resource
from api.opening import is_open
from fastendpoints.runtime import Database

MAX_AHEAD = timedelta(days=365)


async def schedule(db: Database, booking: Booking, location: Location, activity: Activity) -> None:
    """Set the end and a free resource, or refuse the booking."""
    now = datetime.now(UTC)
    if not now < booking.starts_at < now + MAX_AHEAD:
        raise HTTPException(422, "The start must be within the next year")
    booking.ends_at = booking.starts_at + timedelta(minutes=activity.duration_minutes)
    if not is_open(location, booking.starts_at, booking.ends_at):
        raise HTTPException(422, "The location is not open for the whole activity")

    suitable = [
        resource
        for resource in activity.resources
        if resource.location_id == location.id
        and resource.min_capacity <= booking.people <= resource.max_capacity
    ]
    if not suitable:
        raise HTTPException(422, "This activity is not possible here for this many people")

    # One booking per location at a time, so two guests cannot get the same resource.
    await db.exec(select(Location.id).where(Location.id == location.id).with_for_update())
    overlapping = select(Booking.resource_id).where(
        Booking.location_id == location.id,
        Booking.starts_at < booking.ends_at,
        Booking.ends_at > booking.starts_at,
    )
    taken = set(await db.exec(overlapping))
    free = [resource for resource in suitable if resource.id not in taken]
    if not free:
        raise HTTPException(409, "Nothing is free at this time")
    booking.resource_id = min(free, key=lambda r: (r.max_capacity, r.name)).id


async def refuse_if_booked(db: Database, row: Activity | Resource | ActivityResource) -> None:
    """Refuse to delete an activity, a resource or their link while there are bookings to come."""
    # shortcut: a booking made in the same instant can slip through. It keeps its activity and
    # resource; lock the location here too if that becomes a problem.
    upcoming = select(Booking.id).where(Booking.ends_at > datetime.now(UTC))
    match row:
        case Activity():
            upcoming = upcoming.where(Booking.activity_id == row.id)
        case Resource():
            upcoming = upcoming.where(Booking.resource_id == row.id)
        case ActivityResource():
            upcoming = upcoming.where(
                Booking.activity_id == row.activity_id, Booking.resource_id == row.resource_id
            )
    if (await db.exec(upcoming.limit(1))).first():
        raise HTTPException(409, "There are upcoming bookings")
