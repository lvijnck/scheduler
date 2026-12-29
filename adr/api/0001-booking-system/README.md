# ADR 0001: Booking system

|            |                |
| ---------- | -------------- |
| **Status** | Proposed       |
| **Date**   | 2026-12-29     |
| **Scope**  | `services/api` |

## Summary

Guests can book an activity at a location. The API checks the opening slots and picks a free resource, such as an escape room.

## Decisions

| Topic               | Decision                                                                  |
| ------------------- | ------------------------------------------------------------------------- |
| Capacity            | One booking takes the whole resource. The group must fit its `max_people` |
| Who books           | Everyone, also without an account                                         |
| Choosing a resource | The API picks the smallest free one that fits                             |
| Opening             | Weekly slots that may span days. The whole booking must fit in one        |
| Start time          | Any time that fits; fixed start times can come later                      |
| Rate limits         | Set in `api.yaml`. Generation fails if guests can write without one       |

## Models

All belong to a tenant. Everyone can read the first four; owners and managers can change them.

| Model              | Fields                                                                |
| ------------------ | --------------------------------------------------------------------- |
| `Resource`         | location, name, max_people                                            |
| `Activity`         | name, duration_minutes                                                |
| `ActivityResource` | activity, resource: where an activity may take place                  |
| `OpeningSlot`      | location, opens_day, opens_at, closes_day, closes_at                  |
| `Booking`          | location, activity, resource, starts_at, ends_at, people, name, email |

Guests create bookings. Owners, managers and staff can read and cancel them. A booking cannot be changed: cancel it and book again.

Examples of opening slots, in the location's timezone:

- Monday 09:00 to Monday 17:00: a normal day
- Friday 18:00 to Saturday 02:00: a night
- Friday 18:00 to Sunday 20:00: a weekend, so a 48-hour activity fits
- Monday 00:00 to Monday 00:00: always open

## What happens when someone books

A guest sends the location, activity, start time, number of people, name and email. The API then:

1. Checks the rate limit (429).
2. Calculates the end from the activity's duration. The start must be in the future (422).
3. Checks that the booking fits in an opening slot (422). Slots that touch count as one.
4. Finds resources there that allow the activity and fit the group (422 if none).
5. Locks them, so two simultaneous requests cannot get the same one, and takes the first that is free (409 if none).

## What `fastendpoints` needs first

- **References within a tenant.** A resource points to a location. This is already planned in the [`fastendpoints` ADR](../../fastendpoints/0001-yaml-defined-apis/README.md). The foreign key includes the tenant, so rows of different tenants can never be linked.
- **A `time` type.** "Every Friday 18:00" has no date, so `datetime` does not fit.
- **`rate_limit: { requests: 10, seconds: 3600 }`** on an operation. It counts per IP address and endpoint, and is required when guests can create, update or delete.
- **`before_save`**, explained below.

Rate limits are counted in memory, so each API process counts separately. Several processes would need shared storage such as Redis. Behind a proxy, uvicorn must trust the forwarded address (`FORWARDED_ALLOW_IPS`), or all visitors share one limit.

### `before_save`: connecting our own rules

A generated `create` only checks the fields and saves the row. It cannot do steps 2 to 5. `before_save` names one Python function that runs just before saving:

```yaml
create:
  access: [guest]
  rate_limit: { requests: 10, seconds: 3600 }
  fields: [location, activity, starts_at, people, name, email]
  before_save: { call: "api.bookings:place", sets: [resource, ends_at] }
```

`place` fills in `resource` and `ends_at`, or refuses the booking. `sets` tells the generator that these fields come from the function and not from the request.

| Alternative                  | Why not                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| Handwritten booking endpoint | No new option needed, but the generator cannot enforce its rate limit               |
| Booking rules in YAML        | Turns the YAML into a programming language, which the `fastendpoints` ADR rules out |

## Not included

- Showing free times. Guests only find out by trying; this is the logical next step.
- Holidays and one-off openings, listing bookings by date range, minimum group size, cleaning time between bookings, confirmation emails, and guests cancelling their own booking.
- Activities that pause at night, such as a 3-day camp from 09:00 to 17:00.

## Testing

- `fastendpoints`: each addition once, with `tests/sample.yaml`.
- `services/api`: only the `place` function, including nights, weekends, clock changes and simultaneous bookings.
