# ADR 0001: Define APIs in YAML with `fastendpoints`

| | |
|---|---|
| **Status** | Proposed |
| **Date** | 2026-12-29 |
| **Scope** | `packages/fastendpoints`, `apps/booking` |

## Summary

Build `fastendpoints`, a FastAPI plugin that turns YAML files into working API endpoints. YAML declares who may call an endpoint, what input it takes, which rules apply and which rows it writes. Python holds only the business logic. SQLModel defines the tables and Alembic migrates them.

The first app built on it is a booking backend, where customers book seats in timeslots for activities.

## Context

Every new API repeats the same work: check a role, validate input, lock rows, check rules, write rows, record an audit entry. It is tedious to rebuild and easy to get subtly wrong, especially locking and ownership checks.

We want to declare that work once per endpoint and have one tested engine carry it out.

**Goals**

- A simple insert or update endpoint needs only YAML and a generate command.
- Business logic is ordinary, typed, testable Python.
- Mistakes in YAML stop the app at startup, not in production traffic.
- The last seat can never be sold twice.

**Non-goals for the first version**

- Conditions, arithmetic, loops or templates in YAML
- Frontend, real payments, sending email, waitlists, recurring schedules, shared resources
- A worker that runs queued jobs
- A PyPI release

## Decision

| Topic | Decision |
|---|---|
| Stack | Python, FastAPI, Pydantic v2, Postgres |
| Tables | SQLModel classes are the only schema definition |
| Migrations | Alembic; the library never runs them |
| API definition | YAML, one file per group of endpoints |
| Types | Generated code, committed to the repo |
| Business logic | Classes that implement generated base classes |
| YAML coverage | Writes and simple reads; computed reads are normal FastAPI routes |
| Packaging | Standalone library plus a separate booking app |

## Design

### 1. How the parts fit together

```mermaid
flowchart LR
    M[models.py<br/>SQLModel] --> A[Alembic migrations] --> DB[(Postgres)]
    M --> G[fastendpoints generate]
    Y[api/*.yaml] --> G
    G --> T[generated/<br/>models and base classes]
    T --> I[impl/<br/>your logic]
    Y --> E[Engine]
    I --> E
    E --> R[FastAPI routes]
    E --> DB
```

```text
packages/fastendpoints/         engine, validation, code generation, CLI, tests
apps/booking/
  api/*.yaml                    activities, sessions, bookings
  src/booking/
    models.py                   SQLModel tables
    generated/                  do not edit
    impl/                       business logic, one class per group
    routes, auth, settings
  alembic.ini, migrations/
  tests/
adr/                            one directory per decision
```

### 2. Write endpoints: actions

```yaml
actions:
  book_session:
    roles: [customer, admin]
    input:
      session_id: { type: ref, table: sessions, lock: true }
      seats: { type: integer, min: 1 }
    rules:
      - check: session_is_open
      - check: session_not_started
      - check: has_capacity
    effects:
      - insert: bookings
        set:
          session_id: $input.session_id
          user_id: $actor.id
          seats: $input.seats
          status: pending
          expires_at: { fn: hold_expiry }
    after_commit: [start_checkout]
```

This creates `POST /actions/book_session`.

| Element | Allowed |
|---|---|
| Input types | `string`, `integer`, `boolean`, `datetime` (with offset), `timezone`, `ref` |
| Effects | `insert`, `update` (needs `where`), `upsert` (needs `conflict_on`) |
| Values | literals, `$input.*`, `$actor.id`, `$actor.role`, `{ fn: name }` |
| `handler` | A Python method that replaces `rules` and `effects` when they are not enough |
| `sensitive: true` | Redacts an input from audit rows and job payloads |

### 3. What the engine does

Each action runs in one `READ COMMITTED` transaction:

1. Check the role.
2. Validate the input and reject unknown fields.
3. Load referenced rows, with `FOR UPDATE` where `lock: true`.
4. Run the checks in order, stopping at the first failure.
5. Run the effects or the handler.
6. Store the `after_commit` jobs.
7. Write the audit row and commit.

If an action is refused or fails, everything rolls back and the audit row is written in a second transaction.

Behaviour worth reviewing:

- **Validation runs in the engine, not in FastAPI's body parsing.** Otherwise bad input would return an error before the role check. The schemas still appear in `/docs`.
- **Omitted optional inputs** are left out of the write: updates keep the old value, inserts use the default.
- **`where` cannot be empty or use an optional input.** A missing value could otherwise match unintended rows.
- **An update that matches no rows** returns 404.
- **Database constraint violations** return 409 without exposing database messages.

### 4. Business logic

Every check, value function, handler and job named in YAML becomes a typed method on a generated base class:

```python
# generated/logic/bookings.py: do not edit
class BaseBookingsLogic(ABC):
    @abstractmethod
    async def has_capacity(self, ctx: BookSessionContext) -> None: ...

# impl/bookings.py: yours
class BookingsLogic(BaseBookingsLogic):
    async def has_capacity(self, ctx: BookSessionContext) -> None:
        taken = await seats_taken(ctx.db, ctx.refs.session.id)
        if taken + ctx.input.seats > ctx.refs.session.capacity:
            raise Refused("session_full", "Not enough seats left")
```

`ctx.refs.session` is the app's own SQLModel `Session`. `ctx.db` is the open async session. Only the engine commits.

```python
api = FastEndpoints(
    spec="api/", models=models, generated=generated, engine=db,
    logic=[SessionsLogic(), BookingsLogic()],   # activities is YAML only
    roles={"admin", "customer"}, authenticate=auth,
)
app = FastAPI(lifespan=api.lifespan)
app.include_router(api.router)
```

### 5. Read endpoints

```yaml
reads:
  bookings:
    table: bookings
    roles: [customer, admin]
    operations: [list, get]
    owner: { column: user_id, except: [admin] }
    fields: [id, session_id, seats, status, expires_at]
    filters: [session_id, status]
    sort: [created_at]
```

This creates `GET /bookings` and `GET /bookings/{id}`.

- `owner` is required; use `owner: null` for shared data. Forgetting it stops startup instead of leaking rows.
- Someone else's row returns 404.
- Filters are equality only. Paging uses `limit` (default 50, maximum 200) and `offset`.
- Joins and computed fields are normal FastAPI routes. `GET /sessions` is one, because it calculates seats left.

### 6. Code generation

`fastendpoints generate` reads the YAML and SQLModel classes, without a database. It writes input, context, response and query models plus the base classes. Roles, rules and effects are read from YAML at startup, so generated code contains no logic.

- **Drift:** startup and `fastendpoints check` re-render in memory and compare. Stale or hand-edited files are an error.
- **Your code is safe:** a starter `impl/` file is created once and never overwritten.
- **Clean-up:** a `FILES` manifest lists generated files, so ones no longer needed can be removed.

The base classes, separate `impl/` package, per-group files, manifest and `--dry-run` are borrowed from OpenAPI Generator's `python-fastapi` generator. We differ in two ways:

- It uses the first implementation it finds and ignores any others. We pass them explicitly, and missing or duplicate ones stop startup.
- It generates route functions. We build routes at startup so the role check can run before validation.

### 7. SQLModel and Alembic

- **Stale rows:** after waiting for a lock, an ORM session can return a cached object with old values. Ref loading and `ctx.lock(Booking, id)` always reload the locked row.
- **Defaults:** inserts build a model instance, so defaults such as `default_factory=uuid4` apply.
- **Timezones:** timestamps are `DateTime(timezone=True)`. Startup refuses a `datetime` input written to a column without a timezone.
- **Library tables:** `audit_log` and `jobs` are SQLModel classes, so Alembic autogenerate includes them.
- **Schema mismatch:** startup stops and shows the current revision, the latest revision and the command to run.
- **Known gap:** autogenerate does not detect changed `CHECK` constraints. Those migrations are written by hand.

To change a table and its API: edit `models.py`, create and apply the migration, edit the YAML, run `fastendpoints generate`.

### 8. Concurrency

These rules prevent overbooking. Seats taken means confirmed seats plus pending seats whose hold has not expired. A hold lasts 10 minutes by default.

- Anything that takes seats or changes capacity locks the session row first.
- Seats are counted in a separate statement after the lock is held, so bookings committed during the wait are visible.
- Expiry uses `clock_timestamp()`. `now()` is fixed at the start of the transaction and is out of date after a wait.
- When both are locked, the session is always locked before the booking, to avoid deadlocks.
- Confirming an expired hold succeeds only if the seats are still free. Confirming twice is safe.

### 9. Security

- Values are always query parameters. Table and column names come only from validated YAML.
- The user comes from the authenticated request, never from the input.
- `system` is an internal role that HTTP requests can never have. System-only actions return the same 404 as unknown ones.
- Authentication is one interface: `authenticate(request) -> Actor | None`. The booking app's development stub raises unless `ENVIRONMENT` is `development` or `test`, and production will not start without a real implementation.

> [!WARNING]
> The engine cannot tell whether an action needs an ownership check. If a customer action touches an existing row and its YAML has no ownership check, any customer can call it. Reviewers must look for this.

### 10. Responses

Success: `{ "ok": true, "result": { "bookings": [ ... ] } }`

Error: `{ "ok": false, "error": { "code": "session_full", "message": "..." } }`

| Status | When |
|---|---|
| 400 | Invalid input |
| 401 | Not signed in |
| 403 | Role or ownership refused |
| 404 | Unknown action or row |
| 409 | Business rule or database constraint failed |
| 500 | Unexpected error, with details only in the log |

## Alternatives considered

| Alternative | Why not |
|---|---|
| TypeScript, Hono and Zod | Proposed in the original booking spec, but the library is meant for FastAPI |
| Build models dynamically at startup | No build step, but no autocomplete or type checking in business logic |
| Decorators that register functions by name | Shorter, but editors cannot spot missing functions or wrong signatures |
| Use OpenAPI Generator directly | OpenAPI describes requests and responses, not locks, rules or writes |
| `nano-ontology` | Per its docs, runs one action at a time per database and has no datetime type or REST API |
| Expressions in YAML | Grows into a programming language without types, tests or a debugger |
| Everything in YAML, including complex reads | Would need a query language |

## Consequences

**Better**

- New simple endpoints need no Python.
- Locking, auditing and error handling are written and tested once.
- The YAML shows what every endpoint does and who may call it.

**Worse**

- We own and maintain an engine.
- YAML or model changes need a generate step, and generated files add noise to diffs.
- Debugging an action means understanding the engine as well as the YAML.
- Action results return full rows, so tables with secret columns must not be used until columns can be hidden.

## Testing

All tests run against real Postgres, on databases built with `alembic upgrade head`.

1. Two customers book the last seat at once: one succeeds, the other gets `session_full`.
2. 20 parallel bookings for 5 seats: exactly 5 succeed.
3. An expired hold no longer takes up seats.
4. Confirming an expired hold fails when the seats have been taken.
5. Confirming the same booking twice is safe.
6. A customer cannot cancel someone else's booking; an admin can.
7. A customer cannot run `create_session`.
8. `confirm_booking` cannot be called over HTTP.
9. A failing effect rolls back everything, including jobs, and leaves an audit row.
10. Each kind of invalid YAML stops startup with a message naming the action and field.

Further tests cover read ownership and paging, upserts, fresh values after a lock wait, defaults, stale generated files, missing implementations, schema mismatch, and the development login being refused in production.

CI-ready checks: `pytest`, `ruff check`, `pyright`, `fastendpoints check`, `alembic check`.

## Rollout

1. Workspace setup, YAML loading, validation and code generation
2. Engine, effects, audit, jobs, HTTP and reads
3. Booking app: tables, migration, YAML, logic, `GET /sessions`
4. Tests and README
5. Review before anything further

## Open questions

None of these block the first version.

1. One business or a marketplace? *Assumed: one business.*
2. Is there a cancellation deadline? *Assumed: none.*
3. Can a customer book the same session twice? *Assumed: yes.*
4. Which payment and login providers?
5. Keep the name `fastendpoints` if the library is released? A well-known .NET library is called FastEndpoints, and PyPI availability is unchecked.
