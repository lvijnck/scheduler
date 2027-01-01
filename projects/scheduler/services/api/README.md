# api

FastAPI service for the scheduler. It is a member of the uv workspace in `projects/scheduler`.

`api.yaml` defines the models, access rules and endpoints. The code in `src/api/generated` comes
from it, so do not edit that by hand.

## Run

The easiest way is `make up` in `projects/scheduler`, which starts everything the service needs.
To run it yourself, it needs Postgres and an OpenID Connect provider:

| Variable                                   | Example                                                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                             | `postgresql+asyncpg://user:password@localhost:5432/scheduler`                                                           |
| `OIDC_ISSUER`                              | The provider's issuer URL, exactly as the provider reports it                                                           |
| `OIDC_AUDIENCE`                            | The audience the provider puts in access tokens for this API                                                            |
| `OIDC_DISCOVERY_URL`                       | Optional. Only if the API reaches the provider at another address than the issuer                                       |
| `SECRET_FIELDS_KEY`                        | Encrypts the payment tokens. Make one with the command below, and keep it: without it every tenant has to connect again |
| `PAYMENT_TESTMODE`                         | `true` everywhere but in production. Only `false` takes real money                                                      |
| `PUBLIC_URL`                               | The website's address, such as `https://scheduler.example.com`. Mollie sends guests and webhooks there                  |
| `MOLLIE_CLIENT_ID`, `MOLLIE_CLIENT_SECRET` | Our app at Mollie. Register `<PUBLIC_URL>/admin/mollie` there as its redirect URL                                       |
| `MOLLIE_API_URL`                           | Optional. Only to use the fake Mollie in `deploy/mollie`                                                                |

```sh
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

From `projects/scheduler`:

```sh
uv sync --all-packages
uv run --directory services/api alembic upgrade head
uv run uvicorn api.main:app --reload          # serves on http://127.0.0.1:8000
```

All endpoints are listed at `/docs`.

## Change the API

Run these in `services/api`:

```sh
# 1. edit api.yaml
uv run fastendpoints generate
# 2. only if a model changed:
uv run alembic revision --autogenerate -m "describe the change"   # review the file
uv run alembic upgrade head
```

Alembic sees a rename as a removal plus an addition, which loses data. Correct those by hand.
It also adds a new unique constraint on an existing table last. If a new foreign key needs it, move it up.

## Countries and timezones

A migration fills `countries` with the ISO 3166-1 list. Load the dropdown with
`GET /countries` and send the chosen `id` as `country_id`.
Timezones work the same, with `GET /timezones` and `timezone_id`; only those of EU countries are loaded. Postcode, city and street are text;
the frontend can fill them from an address search service.

## Bookings

Set up a location in this order, as owner or manager. Paths start with `/tenants/{tenant_id}`:

1. `POST /locations/{location_id}/resources`: what can be booked, such as an escape room. For three
   identical rooms, create three. `min_capacity` and `max_capacity` are the smallest and largest group.
2. `POST /activities`: what people do there, how long it takes, and optionally what it costs in euros:
   a `base_price` for the group plus a `price_per_person`. Optionally split it with
   `POST /activities/{activity_id}/items`, such as game 1 at minute 0, a break at 15 and game 2 at 30.
3. `POST /activity_resources`: in which resources the activity can take place.
4. `POST /locations/{location_id}/opening_slots`: when the location is open. Send the first period, as
   `starts_at` and `ends_at`; it repeats every week from then on, unless you choose another `frequency`:
   `once`, `daily`, `weekly`, `monthly` or `yearly`. For always open, use exactly one week.
5. Optionally `POST /locations/{location_id}/closing_slots`: a period in which it is closed, such as a holiday.
   It happens once, unless you choose another `frequency`. Closing always overrides opening.
   Bookings already made for that period stay, so cancel those yourself.

Guests see when they can start at `/locations/{location_id}/available_days?activity_id=&month=2027-01` and
`/locations/{location_id}/start_times?activity_id=&day=2027-01-04`: every half hour that fits within the opening
hours. These do not look at bookings yet, so a time can turn out to be taken.

Guests then book in three steps. The reasons are in `adr/api/0003-mollie-payments`.

1. `POST /locations/{location_id}/bookings` holds a time for 15 minutes. The API picks the smallest free resource.
2. `PATCH` on that booking fills in the name and email, or chooses another time. A free booking is now `confirmed`.
3. `POST /payments` starts the payment, and the guest pays at its `checkout_url`. Then `POST /payments/{payment_id}/check`
   asks Mollie what happened, and confirms or cancels the booking. The webhook does the same.

An activity without a price cannot be booked, and one that costs money only after the owner has connected a Mollie
account with `POST /payment_connections`. The admin panel does that on its payments page.

An activity and a resource with bookings that are held or confirmed cannot be unlinked: the database refuses it. Deleting an
activity or resource only hides it, so it takes no new bookings and existing ones stay.
Lists show what was deleted with `?deleted=true`. Bookings can be made up to
`max_days_ahead` days ahead, a setting of the tenant that is 365 by default. The rules are in `src/api/bookings.py`, `src/api/availability.py` and `src/api/opening.py`. Changing slots, durations, prices or capacity does not change
bookings that already exist.

Staff see the bookings of a location at `/locations/{location_id}/bookings`. Owners also see those of all
locations at `/bookings`, and can filter them with `?location_id=`.

Guests may hold 30 times and change 30 bookings per hour from one IP address, counted per process. Behind a proxy, set
uvicorn's `FORWARDED_ALLOW_IPS` to the proxy's address. Otherwise all visitors share one limit.

## Test

In `projects/scheduler`:

```sh
uv run pytest services/api
```
