# ADR 0001: Booking system

|            |                |
| ---------- | -------------- |
| **Status** | Proposed       |
| **Date**   | 2026-12-29     |
| **Scope**  | `services/api` |

## Summary

Guests can book an activity at a location. The API checks the opening slots and picks a free resource, such as an escape room.

## Decisions

| Topic               | Decision                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capacity            | One booking takes the whole resource. The group must fit its `min_capacity` and `max_capacity`                                                                                              |
| Who books           | Everyone, also without an account                                                                                                                                                           |
| Choosing a resource | The API picks the smallest free one that fits                                                                                                                                               |
| Opening             | Weekly slots that may span days. The whole booking must fit in one                                                                                                                          |
| Recurrence          | Slots store their first period and a `frequency`, as in iCalendar (RFC 5545): `once`, `daily`, `weekly`, `monthly` or `yearly`. Opening slots are `weekly` by default, closing slots `once` |
| Closing             | Closing slots always override opening slots                                                                                                                                                 |
| Start time          | Any time that fits. The API offers guests every half hour, whether or not it is already booked                                                                                                                                        |
| Rate limits         | Set in `api.yaml`. Generation fails if guests can write without one                                                                                                                         |

## Models

All belong to a tenant. Everyone can read all but the bookings; owners and managers can change them.

| Model              | Fields                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------- |
| `Resource`         | location, name, min_capacity, max_capacity                                              |
| `Activity`         | name, duration_minutes, base_price and price_per_person (optional), in euros            |
| `ActivityItem`     | activity, name, start_minute: such as game 1, a break and game 2                        |
| `ActivityResource` | activity, resource: where an activity may take place                                    |
| `OpeningSlot`      | location, starts_at, ends_at, frequency                                                 |
| `ClosingSlot`      | location, starts_at, ends_at, frequency                                                 |
| `Booking`          | location, activity, resource, starts_at, ends_at, people, price (optional): for the whole group, name, email, phone (optional) |

A `ClosingSlot` closes a location from one moment to another, such as for a holiday, whatever its opening slots say. No booking may overlap it. Bookings that already exist stay.

An `ActivityItem` lasts until the next one starts, and the last until the activity ends. So the times always add up. Items only inform guests: a booking keeps the resource for the whole activity, including breaks.

**Deleting** never touches bookings. Activities and resources are only marked as deleted: they take no new bookings, and existing bookings keep referring to them. The link between an activity and a resource is really removed, which the database refuses while any booking uses it (409).

Guests create bookings. Owners, managers and staff can read and cancel them. Owners can also list the bookings of all locations at once, at `/tenants/{tenant_id}/bookings`. A booking cannot be changed: cancel it and book again.

Resources, opening slots and bookings belong to a location, so the location is in their path, like the tenant:

| Path                                                         | For                                   |
| ------------------------------------------------------------ | ------------------------------------- |
| `/tenants/{tenant_id}/activities`                            | Activities, shared by all locations   |
| `/tenants/{tenant_id}/activities/{activity_id}/items`        | What happens during an activity       |
| `/tenants/{tenant_id}/activity_resources`                    | Which activity may use which resource |
| `/tenants/{tenant_id}/locations/{location_id}/resources`     | Resources                             |
| `/tenants/{tenant_id}/locations/{location_id}/opening_slots` | Opening slots                         |
| `/tenants/{tenant_id}/locations/{location_id}/closing_slots` | Closing slots                         |
| `/tenants/{tenant_id}/locations/{location_id}/bookings`      | Bookings                              |

Lists under a location only show that location, so there is no single list of bookings across all locations.

**Identical rooms** are separate resources. For three identical escape rooms, create Room 1, 2 and 3 and link each to the activity. They share the location's opening slots. Three groups can then book the same time, and a fourth gets a 409. Staff can see which room each group has.

**Guest details** are stored on the booking; no user account is created. The email address is not verified.

Examples of opening slots, in the location's timezone:

- Monday 09:00 to Monday 17:00: a normal day
- Friday 18:00 to Saturday 02:00: a night
- Friday 18:00 to Sunday 20:00: a weekend, so a 48-hour activity fits
- Monday 00:00 to the next Monday 00:00: always open

A slot repeats in local time, so 18:00 stays 18:00 when the clock changes. It does not apply before its first date. Dates that do not exist, such as 31 April for a monthly slot, are skipped. Later dates are calculated, not stored. The frequency is a Postgres enum, `frequency_enum`, shared by both kinds of slot.

## What happens when someone books

A guest sends the activity, start time, number of people, name, email and optionally a phone number to `POST /tenants/{tenant_id}/locations/{location_id}/bookings`. The API then:

1. Checks the rate limit (429).
2. Calculates the end from the activity's duration, and the price: the base price plus the price per person for everyone. The booking keeps that price. The start must be within the tenant's `max_days_ahead` (422), which is 365 by default and set by the owner.
3. Checks that the booking fits in an opening slot and overlaps no closing slot (422). Slots that touch count as one.
4. Finds resources there that allow the activity and fit the group (422 if none).
5. Locks the location, so two simultaneous requests cannot get the same resource, and takes the smallest that is free (409 if none).
6. Saves the booking and returns the full created object, including the chosen resource and the end time.

## What `fastendpoints` needs first

- **References within a tenant.** A resource points to a location. This is already planned in the [`fastendpoints` ADR](../../fastendpoints/0001-yaml-defined-apis/README.md). The foreign key includes the tenant, so rows of different tenants can never be linked.
- **`parent: location`** on a resource, which puts the location in the path. The generated code checks that the location belongs to the tenant (404), limits every query to it, and sets it on new rows. It cannot be sent in the body.
- **`relations`** on a model, so an activity knows the resources where it can take place, and a location its timezone and opening slots:

  ```yaml
  Location:
    fields: ...
    relations:
      timezone: { model: Timezone }
      opening_slots: { model: OpeningSlot }
      closing_slots: { model: ClosingSlot }
  Activity:
    fields: ...
    relations:
      resources: { model: Resource, through: ActivityResource }
  ```

  They load together with the row, such as `activity.resources` and `location.timezone`, and are part of its responses. They are read-only; links between activities and resources are changed through `activity_resources`.

- **`rate_limit: { requests: 10, seconds: 3600 }`** on an operation. It counts per IP address and endpoint, and is required when guests can create, update or delete.
- **`before_save`**, explained below.
- **`queries`** on a resource: endpoints that only read, such as the days and start times that guests can choose. The generated code checks access and parameters and loads the rows; a function makes the answer, such as `call: api.availability:start_times`.
- **A `deleted` column** on every model, which all endpoints filter on (lists show deleted rows with `?deleted=true`), and **`soft: true`** on a `delete` to set it instead of removing the row.
- **`index`** on a model, for a database index.

Rate limits are counted in memory, so each API process counts separately. Several processes would need shared storage such as Redis. Behind a proxy, uvicorn must trust the forwarded address (`FORWARDED_ALLOW_IPS`), or all visitors share one limit.

### Layout of the generated code

Models and routes get separate directories. Models are flat; routes are nested like the paths:

```text
generated/
  auth.py  base.py  scopes.py
  models/
    activity.py  activity_resource.py  booking.py  country.py  location.py
    membership.py  opening_slot.py  resource.py  tenant.py  timezone.py  user.py
  routes/
    countries/
    timezones/
    tenants/
      routes.py  schemas.py
      memberships/
      activities/
      activity_resources/
      locations/
        routes.py  schemas.py
        resources/
        opening_slots/
        bookings/
```

Every directory under `routes` has a `routes.py` and a `schemas.py`, because request and response schemas belong to an endpoint. This replaces the layout in the `fastendpoints` ADR and moves the existing generated files, so it gets its own PR before the booking code.

### `before_save`: connecting our own rules

A generated `create` only checks the fields and saves the row. It cannot do steps 2 to 5. `before_save` names one Python function that runs just before saving:

```yaml
create:
  access: [guest]
  rate_limit: { requests: 10, seconds: 3600 }
  fields: [activity, starts_at, people, name, email, phone]
  before_save: api.bookings:schedule
```

The generated code has already loaded the tenant and location from the path and the activity from the body, so it passes them along:

```python
async def schedule(
    db: Database, booking: Booking, tenant: Tenant, location: Location, activity: Activity
) -> None: ...
```

`schedule` fills in `resource` and `ends_at`, or refuses the booking.

The resources where the activity can take place come with it, as `activity.resources`. `schedule` keeps those at this location that fit the group, and picks a free one. The timezone and opening slots come with the location.

With `before_save`, the generator no longer reports required fields that are missing from `fields`, because the function may fill them. If it forgets one, saving fails, so its tests must cover this.

| Alternative                  | Why not                                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Handwritten booking endpoint | No new option needed, but the generator cannot enforce its rate limit                                                 |
| Only Pydantic validation     | It checks the request itself, but should not query the database, which opening slots, free resources and locking need |
| Booking rules in YAML        | Turns the YAML into a programming language, which the `fastendpoints` ADR rules out                                   |

## Not included

- A calendar of opening and closing slots, an end date for repeating slots, and rules such as "every second Friday". The frequencies match iCalendar, so a full rule (`RRULE`) can replace them if needed.
- Showing free times. Guests only find out by trying; this is the logical next step.
- One-off openings, listing bookings by date range, minimum group size, cleaning time between bookings, confirmation emails, and guests cancelling their own booking.
- Activities that pause at night, such as a 3-day camp from 09:00 to 17:00.

## Testing

- `fastendpoints`: each addition once, with `tests/sample.yaml`.
- `services/api`: only `schedule` and the available days and start times, including nights, weekends, clock changes and simultaneous bookings.
