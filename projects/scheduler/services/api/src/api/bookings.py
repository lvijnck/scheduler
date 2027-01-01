"""The rules for bookings. The generated endpoints call `schedule`, `change` and `cancel`."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import ColumnElement, inspect
from sqlmodel import and_, func, or_, select, update

from api.generated.models.activity import Activity
from api.generated.models.activity_resource import ActivityResource
from api.generated.models.booking import Booking
from api.generated.models.location import Location
from api.generated.models.payment import Payment
from api.generated.models.tenant import Tenant
from api.opening import is_open
from fastendpoints.runtime import Database

# To fill in the details, and to pay. Bancontact gives guests an hour, which is the longest.
HOLD = timedelta(minutes=15)
HOLD_TO_PAY = timedelta(minutes=75)


async def schedule(
    db: Database, booking: Booking, tenant: Tenant, location: Location, activity: Activity
) -> None:
    """Hold a free resource for a new booking, or refuse it."""
    await place(db, booking, tenant, location, activity)
    booking.status = "held"
    booking.held_until = datetime.now(UTC) + HOLD


async def change(
    db: Database, booking: Booking, tenant: Tenant, location: Location, activity: Activity
) -> None:
    """Hold another time, or complete the booking with the guest's details."""
    moved = any(
        inspect(booking).attrs[name].history.has_changes()
        for name in ("activity_id", "starts_at", "people")
    )
    paying = (await db.exec(select(Payment.id).where(Payment.booking_id == booking.id))).first()
    if booking.status not in ("held", "expired") or (paying and (moved or not is_held(booking))):
        raise HTTPException(410, "This booking can no longer be changed")
    if paying:
        return

    shown = booking.price
    # Also if only the details changed: the hold may have ended, and now it gets longer.
    await place(db, booking, tenant, location, activity)
    if not moved:
        booking.price = shown  # the guest keeps the price that they saw
    booking.status = "held"
    if not (booking.name and booking.email):
        booking.held_until = datetime.now(UTC) + HOLD
    elif booking.price:
        booking.held_until = datetime.now(UTC) + HOLD_TO_PAY
    else:
        booking.status, booking.held_until = "confirmed", None


async def cancel(db: Database, booking: Booking, tenant: Tenant, location: Location) -> None:
    booking.status, booking.held_until = "cancelled", None
    # If the guest is still paying, `check` does this, because it waits for this row.
    paid = update(Payment).where(Payment.booking_id == booking.id, Payment.payment_status == "paid")
    await db.exec(paid.values(lost_booking=True))


async def unlink(db: Database, link: ActivityResource, tenant: Tenant) -> None:
    """Let go of bookings that no longer count. With any other, the database refuses to unlink."""
    gone = update(Booking).where(Booking.activity_resource_id == link.id, ~counts())
    await db.exec(gone.values(activity_resource_id=None))


def counts() -> ColumnElement[bool]:
    """In a query: whether a booking keeps its time taken."""
    held = and_(Booking.status == "held", Booking.held_until > datetime.now(UTC))
    return or_(Booking.status == "confirmed", func.coalesce(held, False))


def is_held(booking: Booking) -> bool:
    return booking.status == "held" and booking.held_until > datetime.now(UTC)


async def place(
    db: Database, booking: Booking, tenant: Tenant, location: Location, activity: Activity
) -> None:
    """Set the end, the price and a free resource, or refuse the booking."""
    now = datetime.now(UTC)
    if not now < booking.starts_at < now + timedelta(days=tenant.max_days_ahead):
        raise HTTPException(422, f"The start must be within the next {tenant.max_days_ahead} days")
    booking.ends_at = booking.starts_at + timedelta(minutes=activity.duration_minutes)
    booking.price = total_price(activity, booking.people)
    if booking.price is None:
        raise HTTPException(422, "This activity has no price yet")
    if booking.price and not tenant.can_receive_payments:
        raise HTTPException(422, "This company cannot receive payments yet")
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

    await lock_location(db, location.id)
    await expire_holds(db, booking)
    occupied = await taken(db, booking)
    free = [resource for resource in suitable if resource.id not in occupied]
    if not free:
        raise HTTPException(409, "Nothing is free at this time")
    booking.resource_id = min(free, key=lambda r: (r.max_capacity, r.name)).id
    link = select(ActivityResource.id).where(
        ActivityResource.activity_id == activity.id,
        ActivityResource.resource_id == booking.resource_id,
    )
    booking.activity_resource_id = (await db.exec(link)).one()


async def lock_location(db: Database, location_id: UUID) -> None:
    """One booking per location at a time, so two guests cannot get the same resource."""
    await db.exec(select(Location.id).where(Location.id == location_id).with_for_update())


async def taken(db: Database, booking: Booking) -> set[UUID]:
    """The resources that other bookings use at that time. Needs the location's lock."""
    overlapping = select(Booking.resource_id).where(
        Booking.location_id == booking.location_id,
        Booking.id != booking.id,
        Booking.starts_at < booking.ends_at,
        Booking.ends_at > booking.starts_at,
        counts(),
    )
    return set(await db.exec(overlapping))


async def expire_holds(db: Database, booking: Booking) -> None:
    """Mark the holds at this location that ended. `taken` already ignores them."""
    ended = select(Booking).where(
        Booking.location_id == booking.location_id,
        Booking.id != booking.id,
        Booking.status == "held",
        Booking.held_until <= datetime.now(UTC),
    )
    # A change locks its booking first and then the location, so waiting here could last forever.
    for old in await db.exec(ended.with_for_update(skip_locked=True)):
        old.status, old.held_until = "expired", None


def total_price(activity: Activity, people: int) -> float | None:
    """What a group pays, in euros. None if the activity has no prices."""
    base, per_person = activity.base_price, activity.price_per_person
    if base is None and per_person is None:
        return None
    return round((base or 0) + (per_person or 0) * people, 2)
