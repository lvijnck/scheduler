"""When guests can book an activity at a location. The generated endpoints call these functions.

Only looks at the opening and closing slots, not at bookings: a start time may already be taken.
`api.bookings` checks everything when someone books.
"""

from calendar import monthrange
from datetime import UTC, date, datetime, timedelta

from api import opening
from api.generated.models.activity import Activity
from api.generated.models.location import Location
from api.generated.models.tenant import Tenant
from fastendpoints.runtime import Database


async def available_days(
    db: Database, tenant: Tenant, location: Location, activity: Activity, month: str
) -> list[date]:
    """The days of a month with at least one start time, in the location's timezone."""
    first = date.fromisoformat(f"{month}-01")
    last = first.replace(day=monthrange(first.year, first.month)[1])
    return sorted({start.date() for start in _between(tenant, location, activity, first, last)})


async def start_times(
    db: Database, tenant: Tenant, location: Location, activity: Activity, day: date
) -> list[datetime]:
    """When the activity can start on a day, in the location's timezone."""
    return _between(tenant, location, activity, day, day)


def _between(
    tenant: Tenant, location: Location, activity: Activity, first: date, last: date
) -> list[datetime]:
    if all(resource.location_id != location.id for resource in activity.resources):
        return []
    now = datetime.now(UTC)
    return opening.start_times(
        location,
        first,
        last,
        timedelta(minutes=activity.duration_minutes),
        earliest=now,
        latest=now + timedelta(days=tenant.max_days_ahead),
    )
