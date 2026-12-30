# ADR 0002: Upsells

|            |                                            |
| ---------- | ------------------------------------------ |
| **Status** | Proposed                                   |
| **Date**   | 2026-12-30                                 |
| **Scope**  | `services/api` and `packages/fastendpoints` |

## Summary

A location can offer upsells, such as pizza or drinks. Guests add them while booking. The booking stores what they chose and at which price, so the amount to pay stays correct when prices change later.

This builds on the [booking system](../0001-booking-system/README.md).

## Decisions

| Topic         | Decision                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Checkout      | The API calculates and stores the total. Guests still pay at the location                             |
| Price         | Per piece, with a quantity                                                                            |
| When          | Only while booking, in the same request and transaction. A booking still cannot be changed             |
| Who sets them | Owners and managers, per location. Everyone can read them                                             |
| Stored prices | The booking keeps a copy of each upsell's name and price                                              |
| Money         | `float`, like the existing prices. The total is rounded to cents                                      |

## Models

Both belong to a tenant.

| Model           | Fields                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `Upsell`        | location, name (unique per location), price: per piece, in euros                                    |
| `BookingUpsell` | booking, upsell, name and price (copied while booking), quantity: 1 to 1000                         |

`Booking` gets a relation `upsells`, so its responses include the chosen upsells.

| Path                                                   | For                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `/tenants/{tenant_id}/locations/{location_id}/upsells` | Upsells, with the same access as resources                                              |
| `/tenants/{tenant_id}/booking_upsells`                 | What was sold: a list for owners, managers and staff, with filters on booking and upsell |

The generator requires a resource for every model in `relations`, so `BookingUpsell` needs the second path anyway.

**Deleting** an upsell only marks it as deleted: it cannot be booked any more, and existing bookings keep it. Cancelling a booking removes its upsells too, as the booking itself is removed.

## What happens when someone books

`POST /tenants/{tenant_id}/locations/{location_id}/bookings` gets an optional field:

```json
"upsells": [{ "upsell_id": "…", "quantity": 3 }]
```

- The request never contains a price. The API copies the name and price from the upsell.
- `price` on the booking stays the total for the whole group, and now includes the upsells. For example, a game of €220 with 3 pizzas of €12 costs €256.
- If the activity has no prices, `price` stays empty, because the total is not known. The upsells still show their own price.
- An upsell that is unknown, deleted or from another location is refused (422). Nothing is saved then.
- The same upsell may be sent twice, and then counts twice.
- Without `upsells`, everything works as before, so the current booking page keeps working.

`schedule` in `api/bookings.py` does this together with its other checks, before it locks the location.

## What `fastendpoints` needs first

A `create` can only save the rows that the YAML fully describes, not a list that the request sends along. A new option, `lines`, adds this:

```yaml
create:
  access: [guest]
  rate_limit: { requests: 10, seconds: 3600 }
  fields: [activity, starts_at, people, name, email, phone]
  lines:
    upsells: { fields: [upsell, quantity], max: 50 } # a relation of the model
  before_save: api.bookings:schedule
```

The generated code:

1. Validates each line, and the number of lines.
2. Checks that the rows they refer to exist in the same scope (422).
3. Makes the new rows and passes them to `before_save` by name, which may fill fields or refuse: `schedule(db, booking, tenant, location, activity, upsells)`.
4. Saves the booking and its lines in one transaction, and returns them together.

Generating fails if:

- the name is not a relation that gives a list, or the relation goes `through` another model
- the model of the lines belongs to another scope, or the resource is the scope itself
- a field is unknown, or already set by the scope or the new row
- a required field is missing and there is no `before_save` to fill it

| Alternative                              | Why not                                                                                      |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| Handwritten booking endpoint             | The generator can no longer enforce its access and rate limit                                |
| Add upsells in requests after booking    | A booking can end up half complete, and guests would need access to a booking after making it |
| A `json` field with upsells on the booking | The database cannot check references, and sales are harder to list                           |

## Migration

Two new tables, and a unique key on `bookings` for the tenant and id, which the new foreign key needs. Existing bookings do not change and have no upsells.

## Not included

- Paying online and a payment status. These can later build on the total and the stored upsells.
- Stock, VAT, prices per person, and upsells for only some activities.
- Changing upsells after booking.
- Choosing upsells on the booking page. That is the next step.

## Testing

- `fastendpoints`: `lines` once, with `tests/sample.yaml`: saving, limits, references to another scope, and that a refusal saves nothing.
- `services/api`: the total and its rounding, prices that stay the same, upsells of another location, activities without prices, and cancelling.
- Tavern: the manager adds an upsell, and a guest sees and books it.
