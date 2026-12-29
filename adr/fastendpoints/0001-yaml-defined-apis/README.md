# ADR 0001: Define APIs in YAML with `fastendpoints`

|            |                          |
| ---------- | ------------------------ |
| **Status** | Proposed                 |
| **Date**   | 2026-12-29               |
| **Scope**  | `packages/fastendpoints` |

## Summary

Build `fastendpoints`, a library that turns one YAML file into a working FastAPI API. The YAML defines the data models, who may use them and which operations exist. A generator turns it into ordinary Python: SQLModel classes, Pydantic schemas and FastAPI routes.

The first version needs no handwritten Python for creating, updating, reading, listing or deleting data. Custom logic inside generated endpoints gets its own ADR later.

## Context

Every new API repeats the same work: define tables, validate input, check roles, keep tenants apart, page through lists. It is tedious to rebuild and easy to get subtly wrong.

We want to declare that work once and generate the rest.

**Goals**

- Creating, updating, reading, listing and deleting need only YAML.
- YAML is the single definition of models, including foreign keys.
- Generated code is plain FastAPI code that you can read and debug.
- Multi-tenancy is declared in YAML, not assumed by the library.
- Mistakes in the YAML stop generation with a clear message.
- Handwritten FastAPI routes work next to the generated ones.

**Non-goals for the first version**

- Custom logic in generated endpoints, except one function before a new row is saved (`before_save`)
- Conditions, arithmetic, loops or templates in YAML
- Computed fields, and joins other than `relations`
- A PyPI release

## Decision

| Topic         | Decision                                                                     |
| ------------- | ---------------------------------------------------------------------------- |
| Stack         | Python, FastAPI, Pydantic v2, SQLModel, Postgres                             |
| Definition    | One YAML file per service                                                    |
| Output        | Generated models, schemas and routes, committed to the repo                  |
| Migrations    | Alembic, based on the generated models                                       |
| Endpoints     | One concept, a resource, with `create`, `update`, `get`, `list` and `delete` |
| Multi-tenancy | A scope declared in YAML, passed to endpoints as a dependency                |
| Access        | A list of roles per operation; `guest`, `user` and `admin` are built in      |
| Sign-in       | External OpenID Connect provider                                             |
| Roles         | Stored in our database                                                       |
| Paging        | `fastapi-pagination`                                                         |
| Packaging     | Standalone library                                                           |

## Design

### 1. How the parts fit together

```mermaid
flowchart LR
    Y["api.yaml"] --> G["fastendpoints generate"]
    G --> M["Models"]
    G --> S["Schemas"]
    G --> R["Routes"]
    M --> A["Alembic migrations"] --> DB[("Postgres")]
    S --> R
    R --> F["FastAPI app"]
    H["Handwritten routes"] --> F
    F --> DB
```

The library has two parts: the generator, and a small runtime with the shared pieces that generated code imports, such as token verification and paging. The YAML is only needed when generating, not when the app runs.

The examples below use a small project tracker with tenants, projects and tasks.

### 2. Installation and finding the YAML

The library is a member of the repository's uv workspace:

```toml
# pyproject.toml (workspace root)
[tool.uv.workspace]
members = ["packages/*", "services/*"]
```

A service adds it as a workspace dependency and points to its YAML file:

```toml
# services/api/pyproject.toml
[project]
dependencies = ["fastendpoints"]

[tool.uv.sources]
fastendpoints = { workspace = true }

[tool.fastendpoints]
spec = "api.yaml"              # paths are relative to this pyproject.toml
output = "src/api/generated"
```

The app installs the runtime and includes the generated router:

```python
from api.generated import router

app = FastAPI()
FastEndpoints(
    engine=engine,
    auth=OIDCAuth(issuer=settings.oidc_issuer, audience=settings.oidc_audience),
).install(app)
app.include_router(router)
```

To generate from the workspace root, run `uv run --directory services/api fastendpoints generate`.

### 3. Generated layout

Models and routes get separate directories. Models are flat; routes are nested like their paths:

```text
services/api/
  pyproject.toml
  api.yaml                  the definition
  alembic.ini, alembic/
  src/api/
    main.py
    generated/              do not edit
      __init__.py           the combined router; imports every model
      FILES                 list of generated files
      base.py               shared columns: id, created_at, last_updated_at
      auth.py               the signed-in user as a dependency
      scopes.py             scope objects and their dependencies
      models/
        tenant.py           SQLModel class
        project.py
        task.py
      routes/
        tenants/
          projects/
            routes.py       the endpoints
            schemas.py      ProjectCreate, ProjectUpdate, ProjectRead
          tasks/
            routes.py
            schemas.py
```

A model without a resource, such as `Tenant` here, only gets a file in `models`. In the first version a model has at most one resource.

### 4. Models

Everything that is stored is a model, including `Tenant`:

```yaml
models:
  Tenant:
    table: tenants
    fields:
      name: { type: string, min_length: 1 }

  Project:
    table: projects
    fields:
      tenant: { ref: Tenant }
      name: { type: string, min_length: 1, max_length: 200 }
      status: { type: enum, values: [active, archived], default: active }
      budget: { type: decimal, optional: true, ge: 0 }

  Task:
    table: tasks
    fields:
      tenant: { ref: Tenant }
      project: { ref: Project, on_delete: cascade }
      title: { type: string, min_length: 1 }
      due_at: { type: datetime, optional: true }
      internal_note: { type: string, optional: true, hidden: true }
    unique:
      - [project, title]
```

- **Types:** `string`, `integer`, `float`, `decimal`, `boolean`, `date`, `datetime`, `timezone` (an IANA name such as `Europe/Amsterdam`), `enum` and `json`.
- **References:** `project: { ref: Project }` creates an indexed `project_id` column with a foreign key. `on_delete` is `restrict` by default.
- **Automatic fields:** every model gets `id` (UUID), `created_at`, `last_updated_at` and `deleted`. Clients cannot set them. Endpoints leave out rows marked as deleted, except lists with `?deleted=true`, and `soft: true` on a `delete` marks a row instead of removing it.
- **Hidden fields:** `hidden: true` leaves a field out of every response.
- **Validation rules** use Pydantic's own names (`min_length`, `max_length`, `ge`, `le`, `pattern`) and are checked by Pydantic, not by database constraints.
- **Datetimes** always become `timestamptz` columns and must include an offset in requests. Postgres stores these as a UTC number, so they take the same 8 bytes as epoch values but keep date functions and readable output.

There are no handwritten table classes for these models. If the format cannot express something, we extend the format.

Generated update endpoints set `last_updated_at`. Raw SQL must set it itself.

#### Are we reinventing OpenAPI?

Partly, so the overlap needs watching. Both describe fields and their validation. The rest is different:

|                                  | OpenAPI                                              | This format                                 |
| -------------------------------- | ---------------------------------------------------- | ------------------------------------------- |
| Describes                        | What requests and responses look like                | What is stored, and who may do what with it |
| Tables, foreign keys, uniqueness | No                                                   | Yes                                         |
| Tenant filtering and roles       | Can name a security scheme, not how rows are limited | Yes                                         |
| Paths, status codes, schemas     | Written by hand                                      | Follow from the model                       |

OpenAPI is therefore an **output**: FastAPI produces it from the generated routes, so `/docs` and client generators work as usual.

We could put our settings in OpenAPI through `x-` extensions. We would then write every path and response by hand, plus the extensions, and still need our own generator.

To keep the format from growing into a second OpenAPI or a programming language, it never describes paths, status codes or response shapes, and never contains logic. An endpoint that needs those is a handwritten route.

### 5. Resources

A resource publishes a model as REST endpoints:

```yaml
resources:
  projects:
    model: Project
    scope: tenant
    operations:
      create: { access: [owner], fields: [name, status, budget] }
      update: { access: [owner], fields: [name, status, budget] }
      get: { access: [owner, member] }
      list:
        { access: [owner, member], filters: [status], sort: [created_at, name] }
```

| Operation | Endpoint                                            | Success                  |
| --------- | --------------------------------------------------- | ------------------------ |
| `create`  | `POST /tenants/{tenant_id}/projects`                | 201 with the new row     |
| `update`  | `PATCH /tenants/{tenant_id}/projects/{project_id}`  | 200 with the updated row |
| `get`     | `GET /tenants/{tenant_id}/projects/{project_id}`    | 200 with the row         |
| `list`    | `GET /tenants/{tenant_id}/projects`                 | 200 with a page of rows  |
| `delete`  | `DELETE /tenants/{tenant_id}/projects/{project_id}` | 204                      |

- Only listed operations exist, and only listed `fields` can be written. Unknown fields are rejected.
- Fields left out of a `PATCH` keep their value. Fields left out of a `POST` use their default.
- Filters are equality only.
- Lists use the request and response format of `fastapi-pagination`. `paging: { size: 250, max_size: 250 }` changes the default and largest page (50 and 100), for example to return all countries at once.

#### Creating related rows

A `create` can add more rows in the same transaction. For example, whoever creates a tenant becomes its owner:

```yaml
create:
  access: [user]
  fields: [name]
  also_create:
    - model: Membership
      set: { user: $user, tenant: $created, role: owner }
```

Values are literals, `$user` (the signed-in user) or `$created` (the new row). There are no conditions or loops; anything more is custom logic. `$user` is refused on operations for guests.

### 6. Scopes and multi-tenancy

A **scope** is a parent row in the path that limits which rows a request can touch. The library knows scopes, but has no built-in idea of a tenant. Multi-tenancy is a scope you declare:

```yaml
models:
  Membership:
    table: memberships
    fields:
      user: { ref: User }
      tenant: { ref: Tenant }
      role: { type: enum, values: [owner, member] }
    unique:
      - [user, tenant]

scopes:
  tenant:
    model: Tenant
    path: /tenants/{tenant_id}
    membership: { model: Membership, user: user, scope: tenant, role: role }
```

#### What this generates

The scope becomes a typed object and a FastAPI dependency. The dependency reads `tenant_id` from the path, loads the tenant, checks the user's membership and role, and returns the object:

```python
# generated/scopes.py
@dataclass(frozen=True)
class TenantScope:
    tenant: Tenant
    user: User | None      # None on endpoints for guests
    roles: frozenset[str]  # the user's roles that count here
```

Every generated endpoint in the scope receives the full object and filters by it:

```python
# generated/routes/tenants/projects/routes.py
@router.get("/tenants/{tenant_id}/projects/{project_id}", response_model=ProjectRead)
async def get_project(
    project_id: UUID,
    db: Database,
    scope: TenantScope = Depends(tenant_scope(access=["owner", "member"])),
) -> Project:
    query = select(Project).where(
        Project.tenant_id == scope.tenant.id,
        Project.id == project_id,
    )
    return await one_or_404(db, query)
```

For every endpoint in the scope:

- **The path id is never trusted by itself.** When roles are required, non-members get 404, so they cannot discover which tenants exist.
- **Every query is filtered**, including `get`, `update` and `delete` by id.
- **Writes take the tenant from the scope object.** It cannot be sent in the body.
- **References stay inside the tenant.** A task cannot point to another tenant's project. Foreign keys include the tenant column, so Postgres enforces this too.

#### Publishing the scope itself

A resource can publish the scope's own model, such as `Tenant` with `scope: tenant`:

- `create` and `list` use `/tenants`, because there is no tenant in the path yet. They cannot require a role.
- `list` returns only the tenants the signed-in user belongs to.
- `get`, `update` and `delete` use `/tenants/{tenant_id}` and work like any other scoped endpoint.

#### Why a scope and not something more generic?

| Option                        | Assessment                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| Built-in `tenant_id`          | Shortest YAML, but forces one name and structure on every project                  |
| Generic filters per operation | Flexible, but each operation must repeat the filter, and forgetting one leaks data |
| Only a path parameter         | Gives an id, but does not check that the user may use it                           |
| **Scope**                     | Path, check and filter are declared once and always applied together               |

A scope is first-class because it is a security boundary, but it is still generic: another project can call it `organisation` or `workspace`, or have none.

**Safeguards.** Generation stops when:

- a resource has no `scope`; global data must say `scope: none`
- a scoped model does not have exactly one reference to the scope's model
- a model that references a scope's model uses `scope: none`

Postgres row-level security could be added later as a second layer.

### 7. Access: a list of roles

Every operation must state its `access`: the roles that may use it. There is no default, so an endpoint can never become public by accident. Three roles are built in, and a membership role cannot reuse their names.

| `access`          | Who                             | Inside a scope                                       |
| ----------------- | ------------------------------- | ---------------------------------------------------- |
| `[guest]`         | Everyone, no account needed     | Tenant must exist; rows are still filtered by tenant |
| `[user]`          | Any signed-in user              | Same, and membership is not required                 |
| `[admin]`         | Platform admins only            | Membership is not required                           |
| `[owner, member]` | Members with one of these roles | Membership is required                               |

For example, visitors could submit a request without an account, while only staff can read them:

```yaml
create:
  access: [guest]
  rate_limit: { requests: 10, seconds: 3600 }
  fields: [name, message]
list: { access: [owner] }
```

With `scope: none` there is no membership, so only the built-in roles are possible.

**Platform admins** are users with a boolean field that you name under `auth.user`, such as `admin: is_admin`. They may do everything in every scope, without a membership. The flag can only be set in the database: the generator refuses to make it writable, or to fill it from a token.

Two things to know about operations for guests:

- A `get` or `list` for guests shows all of that tenant's rows in the resource, with the same fields staff see, except hidden ones.
- A `create`, `update` or `delete` for guests must have a `rate_limit`. It counts per IP address in the memory of each process. Other spam protection is not part of this library.

> [!IMPORTANT]
> The scope is the only row filter in the first version. "Only my own rows" is not supported yet, so signed-in customers cannot be limited to their own records by YAML alone.

### 8. Users and sign-in

**Sign-in is not handled by this library.** An external provider that supports OpenID Connect, the login layer on top of OAuth, handles passwords and sessions. The library verifies the access token: signature, issuer, audience and expiry. Issuer and audience are settings, so local development and production can use different providers.

Users are a normal model, linked to the provider in YAML:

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

The row is created on the user's first signed-in request.

**Why match on `sub` and not on email?** `sub` is the provider's permanent id for an account. Matching on email is common, and works while one provider verifies every address. It breaks in these cases:

- Someone changes their email address and loses access to their data.
- An address is reassigned, for example when an employee leaves, and the new owner gets the old account.
- A provider lets people enter an address without verifying it, and they get someone else's account.

We still store the email for display and contact. It is optional because many providers leave it out of access tokens.

**Roles come from the membership row**, not the token. A user can belong to several tenants with a different role in each, and changes apply immediately. The dependency loads the tenant and memberships in one query.

**A role applies to a location**, or to another part of the scope, with `within: location` on the `membership`. Every endpoint with a location in its path checks that the role is for that location. An empty location is the exception: it gives access to all locations, and endpoints without a location in their path need it. Only reading the tenant itself works with a role at any location. Postgres refuses two memberships of one user for the same location.

### 9. What happens on a request

1. Verify the token and find the user, unless `guest` has access.
2. Load the scope object and check membership and role.
3. Validate the input with Pydantic.
4. Run the query, limited to the scope. Writes and their audit row share one transaction.
5. Return the response, without hidden fields.

Steps 1 and 2 are FastAPI dependencies, so they run before the body's fields are validated.

Errors use FastAPI's standard format, `{ "detail": ... }`:

| Status | When                                                                     |
| ------ | ------------------------------------------------------------------------ |
| 401    | Missing or invalid token                                                 |
| 403    | The role may not perform this operation                                  |
| 404    | Unknown row, or a row or tenant the user has no access to                |
| 409    | A database constraint failed, such as a duplicate                        |
| 422    | Invalid input, or a reference to a row that does not exist in this scope |
| 429    | More requests than the `rate_limit` allows                               |
| 500    | Unexpected error, with details only in the log                           |

**Audit:** each create, update and delete records the user if there is one, plus the resource, operation, row and changed fields, in `audit_log`. Values of hidden fields are not stored. This table belongs to the library and is the only one not defined in YAML. Refused requests go to the application log.

### 10. Handwritten routes

Anything the YAML cannot express is a normal FastAPI route in the same app. It uses the same scope dependency as generated code:

```python
@app.get("/tenants/{tenant_id}/stats")
async def stats(scope: TenantScope = Depends(tenant_scope(access=["admin"]))):
    ...
```

A typical example is `GET /me`, which returns the signed-in user.

### 11. Generating and checking

`fastendpoints generate` needs no database. It validates the YAML first and reports every problem with its line, model or resource, and field: unknown keys, types, models, fields, scopes and roles, a missing `scope` or `access`, and broken safeguards.

- **Clean diffs:** output is sorted and deterministic. The same YAML always gives identical files, and reordering YAML changes nothing. `.gitattributes` marks the files as generated, so GitHub collapses them in reviews.
- **No drift:** `fastendpoints check` fails when generated files are stale or edited by hand. It runs in CI and pre-commit.
- **Clean-up:** files listed in `FILES` that are no longer needed are removed. This and `--dry-run` are borrowed from OpenAPI Generator.

### 12. Migrations

Alembic uses the generated models to autogenerate migrations. To change a model:

1. Edit the YAML.
2. Run `fastendpoints generate`.
3. Run `alembic revision --autogenerate` and review the result.
4. Run `alembic upgrade head`.

The library never runs migrations. Deployment runs step 4 before starting the new version, and `alembic check` in CI catches a missing migration.

Autogenerate sees a renamed field or table as a removal plus an addition, which would lose data. Renames must be corrected by hand in step 3. It also misses changed `enum` values, which are Postgres types; those need an `ALTER TYPE` by hand.

## Alternatives considered

| Alternative                                        | Why not                                                                                                                                       |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Handwritten SQLModel classes, referenced from YAML | Two places to define an API; we want YAML to be the only one                                                                                  |
| Build models and routes in memory at startup       | No generated files, but no autocomplete, harder to debug, and awkward with Alembic                                                            |
| OpenAPI with `x-` extensions, or OpenAPI Generator | See [section 4](#are-we-reinventing-openapi)                                                                                                  |
| Casbin for roles                                   | With scopes, a role check is one comparison against a list. Worth revisiting if roles need inheritance or must be editable while the app runs |
| Roles inside the login token                       | One query less, but changes wait for a new token and roles depend on the provider                                                             |
| Epoch integers for time                            | No smaller, and loses date functions and readable values                                                                                      |

## Consequences

**Better**

- A standard endpoint needs a few lines of YAML and no handwritten Python.
- Generated endpoints are ordinary code: you can read them, set breakpoints and see them in stack traces.
- The YAML shows every model, every endpoint and who may use it.

**Worse**

- We own and maintain a generator and a model format, and anything the format lacks waits until we add it.
- A bug in the generator affects every service until it is fixed and the code is regenerated.
- Model changes need a generate step and a migration.
- Rules that go beyond field validation need handwritten routes until custom logic is designed.

## Testing

The library's tests generate a sample API and run it against real Postgres:

- **Tenant isolation:** reading, listing, updating or referencing another tenant's rows fails
- **Access:** tokens, membership and roles, and what public endpoints can and cannot reach
- **Validation:** input rules, unknown fields, hidden fields, partial updates
- **Lists:** paging, filters and sorting
- **Generation:** identical output on every run, drift detection, clean-up, and a clear message for each kind of invalid YAML

## Rollout

1. Workspace package, YAML validation, and generated models with Alembic
2. Sign-in, scopes and access
3. Generated schemas and routes for the five operations, and paging
4. First use in `services/api`
5. References between two models in the same scope, with foreign keys that include the tenant, and the options for the [booking system](../../api/0001-booking-system/README.md): `parent`, `relations`, `rate_limit` and `before_save`
6. Audit

Custom logic, including checks, handlers, jobs and row locking, follows in a separate ADR.

## Open questions

1. Which OpenID Connect provider will we use? The design works with any.
2. Is "only my own rows" needed soon? _Assumed: no._
3. Is the name `fastendpoints` acceptable for a public release? A well-known .NET library is called FastEndpoints, and PyPI availability is unchecked.
