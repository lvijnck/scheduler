# ADR 0001: Define APIs in YAML with `fastendpoints`

| | |
|---|---|
| **Status** | Proposed |
| **Date** | 2026-12-29 |
| **Scope** | `packages/fastendpoints` |

## Summary

Build `fastendpoints`, a FastAPI plugin that turns YAML files into working API endpoints. YAML defines the data models, who may use them and which operations exist. The library generates the SQLModel classes and Pydantic schemas, and serves the endpoints.

The first version needs no Python for creating, updating, reading or listing data. Custom Python logic gets its own ADR later.

## Context

Every new API repeats the same work: define tables, validate input, check roles, keep tenants apart, page through lists. It is tedious to rebuild and easy to get subtly wrong.

We want to declare that work once and have one tested engine carry it out.

**Goals**

- Creating, updating, reading and listing need only YAML.
- YAML is the single definition of models, including foreign keys.
- Multi-tenancy is declared in YAML, not built into the engine.
- Mistakes in YAML stop the app at startup, not in production traffic.
- Handwritten FastAPI routes work next to the generated ones.

**Non-goals for the first version**

- Custom Python in YAML-defined endpoints: checks, handlers and background jobs
- Conditions, arithmetic, loops or templates in YAML
- Joins and computed fields
- A PyPI release

## Decision

| Topic | Decision |
|---|---|
| Stack | Python, FastAPI, Pydantic v2, SQLModel, Postgres |
| Models | Defined only in YAML; SQLModel classes are generated from them |
| Migrations | Alembic, based on the generated classes |
| Endpoints | One concept, a resource, with `create`, `update`, `get` and `list` |
| Multi-tenancy | A scope declared in YAML |
| Sign-in | External OpenID Connect provider |
| Roles | Stored in our database, checked with Casbin |
| Validation | Pydantic, through normal FastAPI route signatures |
| Paging | `fastapi-pagination` |
| Packaging | Standalone library |

## Design

### 1. How the parts fit together

```mermaid
flowchart LR
    Y["YAML spec"] --> G["fastendpoints generate"]
    G --> M["SQLModel classes"]
    G --> S["Pydantic schemas"]
    M --> A["Alembic migrations"] --> DB[("Postgres")]
    Y --> E["Engine"]
    M --> E
    S --> E
    E --> R["FastAPI routes"]
    E --> DB
```

The examples below use a small project tracker with tenants, projects and tasks.

### 2. Installation and finding the YAML

The library is a member of the repository's uv workspace:

```toml
# pyproject.toml (workspace root)
[tool.uv.workspace]
members = ["packages/*", "services/*"]
```

A service adds it as a workspace dependency and says where its YAML lives:

```toml
# services/api/pyproject.toml
[project]
dependencies = ["fastendpoints"]

[tool.uv.sources]
fastendpoints = { workspace = true }

[tool.fastendpoints]
package = "api"            # the service's Python package
spec = "spec"              # YAML directory, inside that package
generated = "generated"    # output directory, inside that package
```

```text
packages/fastendpoints/     the library
services/api/
  pyproject.toml
  alembic.ini, migrations/
  src/api/
    spec/*.yaml             models, scopes and resources
    generated/              do not edit
    main.py
```

`[tool.fastendpoints]` is the only place the location is set. `pyproject.toml` is not part of an installed package, so the app cannot rely on it in production. `generate` therefore records the location in the generated package, and the app passes that package in:

```python
from api import generated

api = FastEndpoints(
    generated,
    engine=engine,
    auth=OIDCAuth(issuer=settings.oidc_issuer, audience=settings.oidc_audience),
)
app = FastAPI(lifespan=api.lifespan)
app.include_router(api.router)
```

- The YAML sits inside the Python package, so it is included when the service is built, and is found regardless of the working directory.
- All `*.yaml` files in the directory are loaded and merged. Defining the same name twice is an error.
- Run the CLI for one service from the workspace root with `uv run --directory services/api fastendpoints generate`.

### 3. Models

```yaml
models:
  Project:
    table: projects
    fields:
      tenant: { ref: Tenant }
      name: { type: string, min: 1, max: 200 }
      status: { type: enum, values: [active, archived], default: active }
      budget: { type: decimal, optional: true }

  Task:
    table: tasks
    fields:
      tenant: { ref: Tenant }
      project: { ref: Project, on_delete: cascade }
      title: { type: string, min: 1 }
      due_at: { type: datetime, optional: true }
      internal_note: { type: string, optional: true, hidden: true }
    unique:
      - [project, title]
```

- **Types:** `string`, `integer`, `decimal`, `boolean`, `date`, `datetime`, `enum` and `json`.
- **References:** `project: { ref: Project }` creates an indexed `project_id` column with a foreign key. `on_delete` is `restrict` by default.
- **Automatic fields:** every model gets `id` (UUID), `created_at` and `last_updated_at`. Clients cannot set them.
- **Hidden fields:** `hidden: true` leaves a field out of every response.
- **Datetimes** always become `timestamptz` columns and must include an offset in requests. Postgres stores these as a UTC number, so they take the same 8 bytes as epoch values but keep date functions and readable output.
- **Rules such as `min`, `max` and enum values** are checked by Pydantic, not by database constraints.

There are no handwritten table classes for these models. If the format cannot express something, we extend the format.

`last_updated_at` is set by the engine. Raw SQL that bypasses it must set the column itself.

### 4. Resources

A resource publishes a model as REST endpoints. Reading and writing work the same way:

```yaml
resources:
  projects:
    model: Project
    scope: tenant
    operations:
      create: { roles: [admin], fields: [name, status, budget] }
      update: { roles: [admin], fields: [name, status, budget] }
      get:    { roles: [admin, member] }
      list:   { roles: [admin, member], filters: [status], sort: [created_at, name] }
```

| Operation | Endpoint | Success |
|---|---|---|
| `create` | `POST /tenants/{tenant_id}/projects` | 201 with the new row |
| `update` | `PATCH /tenants/{tenant_id}/projects/{project_id}` | 200 with the updated row |
| `get` | `GET /tenants/{tenant_id}/projects/{project_id}` | 200 with the row |
| `list` | `GET /tenants/{tenant_id}/projects` | 200 with a page of rows |

- Only listed operations exist, and only listed `fields` can be written. Unknown fields are rejected.
- Fields left out of a `PATCH` keep their value. Fields left out of a `POST` use their default.
- Filters are equality only.
- Lists use the request and response format of `fastapi-pagination`.

### 5. Multi-tenancy

The engine has no built-in idea of a tenant or a `tenant_id` column. It knows one general concept, a **scope**: a parent row in the path that limits which rows a request can touch. Multi-tenancy is a scope that you declare:

```yaml
models:
  Tenant:
    table: tenants
    fields:
      name: { type: string, min: 1 }

  Membership:
    table: memberships
    fields:
      user: { ref: User }
      tenant: { ref: Tenant }
      role: { type: enum, values: [admin, member] }
    unique:
      - [user, tenant]

scopes:
  tenant:
    model: Tenant
    path: /tenants/{tenant_id}
    membership: { model: Membership, user: user, scope: tenant, role: role }
```

A resource with `scope: tenant` then gets all of this:

1. **Path:** its endpoints sit under `/tenants/{tenant_id}`.
2. **Membership:** the signed-in user must have a `Membership` row for that tenant. The id in the path is never trusted on its own. Non-members get 404, so they cannot discover which tenants exist.
3. **Filtering:** every query includes the tenant, including `get` and `update` by id.
4. **Writes:** the tenant is filled in from the path and cannot be sent in the body.
5. **References:** a task cannot point to another tenant's project. Generated foreign keys include the tenant column, so Postgres enforces this too.

**Safeguards**

- `scope` is required on every resource. Global data must say `scope: none`.
- A scoped model must have exactly one reference to the scope's model.
- `scope: none` is refused for a model that references a scope's model, so forgetting the scope cannot expose tenant data.

**Why not build in `tenant_id`?** It would save a few lines of YAML, but force one name and one structure on every project. With scopes, another project can use `organisation` or `workspace`, or no tenancy at all, without engine changes.

**The cost** is that tenancy is only as good as the YAML, which is why the safeguards above stop startup. Postgres row-level security could be added later as a second layer.

### 6. Users, sign-in and roles

**Sign-in is not handled by this library.** An external provider that supports OpenID Connect, the login layer on top of OAuth, handles passwords and sessions. The library verifies the access token on each request: signature, issuer, audience and expiry. Issuer and audience are settings, so local development and production can use different providers.

**Users are a normal model**, linked to the provider in YAML:

```yaml
models:
  User:
    table: users
    fields:
      subject: { type: string, unique: true, hidden: true }
      email: { type: string, optional: true }

auth:
  user: { model: User, claims: { subject: sub, email: email } }
```

- The row is created on the user's first request.
- Users are matched on the provider's user id (`sub`), never on email. Matching on email could let someone take over an account.
- `email` is optional because many providers leave it out of access tokens.

**Roles come from the membership row**, not the token. A user can belong to several tenants with a different role in each, and changes apply immediately. The cost is one small query per request.

**Casbin decides** whether a role may perform an operation on a resource. The library builds the Casbin policy from the `roles` lists at startup, and anything not listed is refused. Casbin only answers yes or no; it does not filter lists. The scope does that.

For `scope: none` there is no membership and so no role. Those operations use `roles: [authenticated]`, meaning any signed-in user.

> [!IMPORTANT]
> The scope is the only row filter in the first version. Everyone whose role allows `list` sees all of the tenant's rows in that resource. "Only my own rows" is not supported yet.

### 7. What happens on a request

1. Verify the token and find the user.
2. Check membership of the scope and read the role.
3. Ask Casbin whether the role may perform the operation.
4. Validate the input with Pydantic.
5. Run the query, limited to the scope. Writes and their audit row share one transaction.
6. Return the response, without hidden fields.

Steps 1 to 3 are FastAPI dependencies, so they run before the body's fields are validated. All schemas appear in `/docs`.

Errors use FastAPI's standard format, `{ "detail": ... }`:

| Status | When |
|---|---|
| 401 | Missing or invalid token |
| 403 | The role may not perform this operation |
| 404 | Unknown row, or a row or tenant the user has no access to |
| 409 | A database constraint failed, such as a duplicate |
| 422 | Invalid input, or a reference to a row that does not exist in this scope |
| 500 | Unexpected error, with details only in the log |

**Audit:** each create and update records the user, resource, operation, row and changed fields in `audit_log`. Values of hidden fields are not stored. This table belongs to the library and is the only one not defined in YAML. Refused requests go to the application log.

### 8. Handwritten routes

Anything the YAML cannot express is a normal FastAPI route in the same app. It can use the generated models and the same access checks:

```python
@app.get("/tenants/{tenant_id}/stats")
async def stats(access: Access = Depends(api.access("tenant", roles=["admin"]))):
    ...
```

The first version needs handwritten routes for at least two things:

- **Creating a tenant**, because it must also make the creator its first admin.
- **Listing the tenants a user belongs to**, because that spans several tenants.

### 9. Code generation

`fastendpoints generate` reads the YAML and writes the SQLModel classes and the Pydantic schemas for input, filters and responses. It needs no database. Generated files are committed.

- **Clean diffs:** output is sorted and deterministic. The same YAML always gives identical files, and reordering YAML changes nothing. `.gitattributes` marks the files as generated, so GitHub collapses them in reviews.
- **No drift:** startup and `fastendpoints check` regenerate in memory and compare. Stale or hand-edited files are an error.
- **Clean-up:** a `FILES` manifest lists generated files, so ones no longer needed are removed. This and `--dry-run` are borrowed from OpenAPI Generator.

### 10. Migrations

Alembic uses the generated SQLModel classes to autogenerate migrations. To change a model:

1. Edit the YAML.
2. Run `fastendpoints generate`.
3. Run `alembic revision --autogenerate` and review the result.
4. Run `alembic upgrade head`.

The library never runs migrations. If the live database does not match, startup stops and shows the current revision, the latest revision and the command to run.

Autogenerate sees a renamed field or table as a removal plus an addition, which would lose data. Renames must be corrected by hand in step 3.

### 11. Startup validation

The app refuses to start, naming the file, the model or resource, and the field, when:

- the YAML has unknown keys, types, models, fields, scopes or roles
- a resource has no `scope`, an operation has no `roles`, or a scope safeguard is broken
- generated files are out of date
- the database does not match the models

## Alternatives considered

| Alternative | Why not |
|---|---|
| Handwritten SQLModel classes, referenced from YAML | Two places to define an API; we want YAML to be the only one |
| Create all classes in memory at startup | No generated files, but no autocomplete or type checking, and harder to use with Alembic |
| Use OpenAPI Generator directly | OpenAPI describes requests and responses, not tables, access or tenancy |
| A built-in `tenant_id` column | Forces one tenancy structure on every project |
| Roles inside the login token | One query less, but changes wait for a new token and roles depend on the provider |
| Casbin for filtering lists too | It judges one item at a time, so every row would have to be loaded first |
| Epoch integers for time | No smaller, and loses date functions and readable values |

## Consequences

**Better**

- A standard endpoint needs a few lines of YAML and no Python.
- Tenant isolation, access checks and paging are written and tested once.
- The YAML shows every model, every endpoint and who may use it.

**Worse**

- We own and maintain an engine and a model format, and anything the format lacks waits until we add it.
- Model changes need a generate step and a migration.
- Rules that go beyond field validation need handwritten routes until custom logic is designed.

## Testing

The library's tests run against real Postgres:

- **Tenant isolation:** reading, listing, updating or referencing another tenant's rows fails
- **Access:** tokens, membership, roles, and default refusal
- **Validation:** input rules, unknown fields, hidden fields, partial updates
- **Lists:** paging, filters and sorting
- **Generation:** identical output on every run, drift detection, and clean-up
- **Startup:** each kind of invalid YAML gives a clear message
- **Packaging:** the YAML is found in an installed, non-editable build

## Rollout

1. Workspace package, YAML loading, validation and code generation
2. Alembic integration
3. Sign-in, scopes and roles
4. The four operations, paging and audit
5. First use in `services/api`

Custom Python logic, including checks, handlers, jobs and row locking, follows in a separate ADR.

## Open questions

1. Which OpenID Connect provider will we use? The design works with any.
2. Is `delete` needed in the first version? *Assumed: no.*
3. Is "only my own rows" needed soon? *Assumed: no.*
4. Is the name `fastendpoints` acceptable for a public release? A well-known .NET library is called FastEndpoints, and PyPI availability is unchecked.
