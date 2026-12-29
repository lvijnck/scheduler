# api

FastAPI service for the scheduler. It is a member of the repository's uv workspace.

`api.yaml` defines the models, access rules and endpoints. The code in `src/api/generated` comes
from it, so do not edit that by hand.

## Run

The easiest way is `make up` in the repository root, which starts everything the service needs.
To run it yourself, it needs Postgres and an OpenID Connect provider:

| Variable             | Example                                                                           |
| -------------------- | --------------------------------------------------------------------------------- |
| `DATABASE_URL`       | `postgresql+asyncpg://user:password@localhost:5432/scheduler`                     |
| `OIDC_ISSUER`        | The provider's issuer URL, exactly as the provider reports it                     |
| `OIDC_AUDIENCE`      | The audience the provider puts in access tokens for this API                      |
| `OIDC_DISCOVERY_URL` | Optional. Only if the API reaches the provider at another address than the issuer |

From the repository root:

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

## Team

Owners add people with `POST /tenants/{tenant_id}/memberships`: a `user_id`, a `role` and the `location_id` where
they have that role. For several locations, add one membership for each; the roles may differ.

Without a `location_id`, the role is for **all** locations, so ask for confirmation before sending that.
Activities, the links to resources and the team belong to the whole tenant, so those need such a role.

## Bookings

Set up a location in this order, as owner or manager. Paths start with `/tenants/{tenant_id}`:

1. `POST /locations/{location_id}/resources`: what can be booked, such as an escape room. For three
   identical rooms, create three. `min_capacity` and `max_capacity` are the smallest and largest group.
2. `POST /activities`: what people do there, and how long it takes.
3. `POST /activity_resources`: in which resources the activity can take place.
4. `POST /locations/{location_id}/opening_slots`: when the location is open. Send the first period, as
   `starts_at` and `ends_at`; it repeats every week from then on, unless you choose another `frequency`:
   `once`, `daily`, `weekly`, `monthly` or `yearly`. For always open, use exactly one week.
5. Optionally `POST /locations/{location_id}/closing_slots`: a period in which it is closed, such as a holiday.
   It happens once, unless you choose another `frequency`. Closing always overrides opening.
   Bookings already made for that period stay, so cancel those yourself.

Guests then book with `POST /locations/{location_id}/bookings`. The API picks the smallest free resource.
An activity and a resource with bookings cannot be unlinked: the database refuses it. Deleting an
activity or resource only hides it, so it takes no new bookings and existing ones stay.
Lists show what was deleted with `?deleted=true`. Bookings can be made up to
`max_days_ahead` days ahead, a setting of the tenant that is 365 by default. The rules are in `src/api/bookings.py` and `src/api/opening.py`. Changing slots, durations or capacity does not change
bookings that already exist.

Staff see the bookings of a location at `/locations/{location_id}/bookings`. Owners also see those of all
locations at `/bookings`, and can filter them with `?location_id=`.

Guests may try 10 bookings per hour from one IP address, counted per process. Behind a proxy, set
uvicorn's `FORWARDED_ALLOW_IPS` to the proxy's address. Otherwise all visitors share one limit.

## Test

```sh
uv run pytest services/api
```
