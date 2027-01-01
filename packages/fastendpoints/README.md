# fastendpoints

Generates a FastAPI API from one YAML file: SQLModel tables, Pydantic schemas and routes, with
sign-in, roles, tenant isolation, paging and filters. The design is in
`adr/0001-yaml-defined-apis`. For a complete example, see
`projects/scheduler/services/api/api.yaml`.

## Use it in a service

```toml
# projects/<project>/services/<name>/pyproject.toml
[project]
dependencies = ["fastendpoints"]

[tool.uv.sources]              # the number of ../ depends on where the service is
fastendpoints = { path = "../../../../packages/fastendpoints", editable = true }

[tool.fastendpoints]           # paths are relative to this file
spec = "api.yaml"
output = "src/<name>/generated"
```

Run these in the service's directory:

```sh
uv run fastendpoints generate             # write the code
uv run fastendpoints generate --dry-run   # only show which files would change
uv run fastendpoints check                # fail if the code is out of date (for CI)
```

Do not edit the output. Commit it, and keep it out of formatters.

```python
from my_service.generated import router

app = FastAPI()
FastEndpoints(engine=engine, auth=OIDCAuth(issuer=..., audience=...)).install(app)
app.include_router(router)
```

Handwritten routes can use the generated `CurrentUser` and scope dependencies, such as
`Depends(tenant_scope(["owner"]))`.

## Rules worth knowing

- Every operation states its `access`, a list of roles. Built in are `guest` (everyone), `user` (anyone
  signed in) and `admin` (platform admins). Other roles come from the membership model.
- Platform admins may do everything. Name the boolean field that marks them under `auth.user`, such as
  `admin: is_admin`. It can only be set in the database.
- Every resource states its `scope`; global data says `scope: none`.
- An `enum` becomes a Postgres type named after the field, such as `role_enum`. Fields with the same name share
  it, so they need the same values. Rows sort in the order of `values`. Alembic does not notice changed
  values; add them by hand: `op.execute("ALTER TYPE role_enum ADD VALUE 'guide'")`.
- References appear as `<name>_id` in requests and responses.
- The first `sort` field is the default order; prefix it with `-` in a request to reverse it.
- Lists are paged: 50 rows by default and at most 100. Change that per list with
  `paging: { size: 250, max_size: 250 }`, for example to load all options of a dropdown at once.
- Models in the same scope can refer to each other. The foreign key includes the scope, so Postgres also
  refuses references to another tenant's rows.
- `parent: location` on a resource puts that reference in the path:
  `/tenants/{tenant_id}/locations/{location_id}/bookings`. It limits every query and is set on new rows.
  The parent needs a resource of its own, and only one level is supported.
- `list_all` on such a resource also lists the rows of all parents, at `/tenants/{tenant_id}/bookings`. It
  has the same options as `list`, and can filter on the parent.
- `relations` on a model load related rows with it, and add them to its responses:

  ```yaml
  Location:
    relations:
      timezone: { model: Timezone } # Location refers to it: one row
      opening_slots: { model: OpeningSlot } # it refers to Location: a list
  Activity:
    relations:
      resources: { model: Resource, through: ActivityResource } # linked by another model: a list
  ```

  Code can use them directly, such as `location.timezone.name`. Everyone who can read the location sees
  them, whatever the `access` of the related resource. They are read-only, and lists are not paged, so
  only use them for short lists.

- `rate_limit: { requests: 10, seconds: 3600 }` on an operation limits each IP address, per endpoint.
  Generating fails if guests can create, update or delete without one. Requests are counted in memory,
  so each process counts separately.
- `before_save: my_service.bookings:schedule` on a `create` calls your async function just before saving,
  in the same transaction. It gets the session, the new row, and every row that the request refers to by
  name, including the scope: `schedule(db, booking, tenant, location, activity)`. It may fill fields or raise an `HTTPException`. The
  generator no longer reports required fields missing from `fields`; if your function forgets one, the
  request fails with a 500.
- `before_save` on an `update` works the same. The row already has the new values, and the function also gets
  the rows that the request did not mention. Its queries still find the old values in the database.
- `before_delete: my_service.bookings:cancel` on a `delete` calls your function before the row is deleted, or
  marked as deleted. It gets the session, the row, its parent and its scope, and may refuse or change them.
- `secret: true` on a `string` field encrypts it in the database, and leaves it out of every response, like
  `hidden`. Your own code reads and sets it as normal text. The key is the environment variable
  `SECRET_FIELDS_KEY`, made with `Fernet.generate_key()` from `cryptography`. Without that key the values are
  lost. A secret field cannot be unique, indexed, filtered or sorted. Alembic writes its type as
  `fastendpoints.types.Encrypted()`; change that to `sa.String()` in the migration.
- `queries` on a resource add endpoints that only read, below one of its rows. Your async function makes the
  answer, such as for `GET /tenants/{tenant_id}/locations/{location_id}/start_times?activity_id=&day=`:

  ```yaml
  locations:
    model: Location
    scope: tenant
    operations: ...
    queries:
      start_times:
        access: [guest]
        params:
          activity: { ref: Activity }
          day: { type: date }
        returns: [datetime] # a list; or one value: `returns: datetime`
        call: my_service.availability:start_times
  ```

  Parameters have the same types and rules as fields. The generated code checks them and the access, and
  gives a 404 if a row does not exist in this scope. The function gets the session, and by name the row, its
  scope and the parameters: `start_times(db, location, tenant, activity, day)`. It may raise an
  `HTTPException`. Lists are not paged, so keep them short.

  For an answer with several values, name them: `returns: { id: string, name: string }`, or
  `returns: [{ id: string, name: string }]` for a list. Anything else that the function returns is left out.

- `actions` on a resource are for what is not creating, updating or deleting a row. Each is a `POST` below one
  row, such as `POST /tenants/{tenant_id}/payments/{payment_id}/check`:

  ```yaml
  payments:
    actions:
      check:
        access: [guest]
        rate_limit: { requests: 60, seconds: 3600 }
        returns: string # the same options as in `queries`
        call: my_service.payments:check
  ```

  The function gets the session, and by name the row and its scope: `check(db, payment, tenant)`. The row is
  locked until the function is done, and its changes are saved. An action has no input yet.

- Every model has a `deleted` column, which responses include. Generated endpoints leave out rows where it
  is set: they give a 404 and cannot be referred to. Lists have a filter for it, which is `false` by
  default: `?deleted=true` shows only deleted rows, to everyone who may use the list.
- `soft: true` on a `delete` sets that column instead of removing the row. Rows that refer to it keep doing
  so, and its unique values can be used again. Handwritten queries must filter on `deleted` themselves.
- `index: [[location, ends_at]]` on a model adds a database index. References already have one.
- `user` inside a scope does not require membership. Use roles for that.

## Not supported yet

- `json` fields, the audit log, and custom logic in generated endpoints other than `before_save`,
  `before_delete`, `queries` and `actions`.

`fastendpoints.testing.TokenIssuer` is a small sign-in provider for tests.
