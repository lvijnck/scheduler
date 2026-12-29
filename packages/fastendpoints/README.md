# fastendpoints

Generates a FastAPI API from one YAML file: SQLModel tables, Pydantic schemas and routes, with
sign-in, roles, tenant isolation, paging and filters. The design is in
`adr/fastendpoints/0001-yaml-defined-apis`. For a complete example, see `services/api/api.yaml`.

## Use it in a service

```toml
# services/<name>/pyproject.toml
[project]
dependencies = ["fastendpoints"]

[tool.uv.sources]
fastendpoints = { workspace = true }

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
- References appear as `<name>_id` in requests and responses.
- The first `sort` field is the default order; prefix it with `-` in a request to reverse it.
- Lists are paged: 50 rows by default and at most 100. Change that per list with
  `paging: { size: 250, max_size: 250 }`, for example to load all options of a dropdown at once.
- Models in the same scope can refer to each other. The foreign key includes the scope, so Postgres also
  refuses references to another tenant's rows.
- `parent: location` on a resource puts that reference in the path:
  `/tenants/{tenant_id}/locations/{location_id}/bookings`. It limits every query and is set on new rows.
  The parent needs a resource of its own, and only one level is supported.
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
  name: `schedule(db, booking, location, activity)`. It may fill fields or raise an `HTTPException`. The
  generator no longer reports required fields missing from `fields`; if your function forgets one, the
  request fails with a 500.
- `before_delete: my_service.bookings:refuse_if_booked` on a `delete` works the same, with the session and
  the row: `refuse_if_booked(db, row)`.
- Every model has a `deleted` column. Generated endpoints leave out rows where it is set: they give a 404,
  cannot be referred to, and are not in lists. A row's own reference still shows a deleted row.
- `soft: true` on a `delete` sets that column instead of removing the row. Rows that refer to it keep doing
  so, and its unique values can be used again. Handwritten queries must filter on `deleted` themselves.
- `index: [[location, ends_at]]` on a model adds a database index. References already have one.
- A `time` is a time of day, without a date or UTC offset.
- `user` inside a scope does not require membership. Use roles for that.

## Not supported yet

- `json` fields, the audit log, and custom logic in generated endpoints other than `before_save`.

`fastendpoints.testing.TokenIssuer` is a small sign-in provider for tests.
