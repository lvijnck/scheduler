"""The rules for new bookings. The generated endpoint calls `schedule` just before saving."""

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlmodel import select

from api.generated.models.activity import Activity
from api.generated.models.activity_resource import ActivityResource
from api.generated.models.booking import Booking
from api.generated.models.location import Location
from api.generated.models.tenant import Tenant
from api.opening import is_open
from fastendpoints.runtime import Database


async def schedule(
    db: Database, booking: Booking, tenant: Tenant, location: Location, activity: Activity
) -> None:
    """Set the end, the price and a free resource, or refuse the booking."""
    now = datetime.now(UTC)
    if not now < booking.starts_at < now + timedelta(days=tenant.max_days_ahead):
        raise HTTPException(422, f"The start must be within the next {tenant.max_days_ahead} days")
    booking.ends_at = booking.starts_at + timedelta(minutes=activity.duration_minutes)
    if activity.price is not None:
        booking.price = round(activity.price * booking.people, 2)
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
    link = select(ActivityResource.id).where(
        ActivityResource.activity_id == activity.id,
        ActivityResource.resource_id == booking.resource_id,
    )
    booking.activity_resource_id = (await db.exec(link)).one()
