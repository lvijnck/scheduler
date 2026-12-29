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
- `user` inside a scope does not require membership. Use roles for that.

## Not supported yet

- References between two models in the same scope. The generator refuses them.
- `json` fields, the audit log, and custom logic in generated endpoints.

`fastendpoints.testing.TokenIssuer` is a small sign-in provider for tests.
