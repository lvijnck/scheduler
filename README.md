# scheduler

The scheduler: Python services and packages, and a Next.js frontend. Python is managed as a [uv](https://docs.astral.sh/uv/) workspace.

## Layout

```
pyproject.toml     # workspace root: members, shared dev tools (pytest, httpx2, ruff)
uv.lock            # single lockfile for the whole workspace
conftest.py        # test fixtures shared by all members
adr/               # decisions, one directory per topic
packages/
  fastendpoints/   # generates a FastAPI API from YAML (see packages/fastendpoints/README.md)
tests/api/         # Tavern tests for the running API
deploy/            # Docker Compose files and the local Keycloak setup
Makefile           # all common commands
services/
  api/             # FastAPI service (see services/api/README.md)
  frontend/        # Next.js frontend (see services/frontend/CLAUDE.md)
```

## Getting started

You need Docker, and for development also uv, Python 3.12 and Node.js 26 or newer. Run `make` to see every
command.

```sh
make up       # start everything in the background
make down     # stop, and keep the database
```

| What                                 | Where                                        |
| ------------------------------------ | -------------------------------------------- |
| Frontend                             | http://localhost:3001                        |
| API documentation                    | http://localhost:8000/docs                   |
| Keycloak, the local sign-in provider | http://localhost:8180 (`admin` / `admin`)    |
| Postgres                             | `localhost:5432` (`scheduler` / `scheduler`) |

The first time, `make up` also runs the API tests, so that you have some companies, locations and bookings
to start with. A new database gets them again.

A tenant's booking page is at `http://localhost:3001/<tenant id>/book`. It needs a location with opening
slots, and an activity linked to a resource there. To find one, run this in `make psql`:

```sql
SELECT DISTINCT tenant_id FROM resources WHERE NOT deleted;
```

The ports are fixed in `deploy/docker-compose.yml`. To use another database password, set `DB_PASSWORD`
(letters and digits) before the first `make up`. Postgres only reads it when it creates the database.

For hot reload, add the development file. Saved code changes then show up in the
API and the frontend:

```sh
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.dev.yml up --build
```

### Try the API

Keycloak has five test users: `owner`, `manager`, `staff`, `visitor` and `admin`, all `@example.com` with
password `password`. The names are only a suggestion: except for `admin`, a user has no role until
they create a tenant or an owner adds them to one.

```sh
TOKEN=$(make token)               # or: make token as=staff
curl localhost:8000/me -H "Authorization: Bearer $TOKEN"
curl localhost:8000/tenants -H "Authorization: Bearer $TOKEN" --json '{"name": "My gym"}'
```

Platform admins can do everything in every tenant. Locally, `admin` is one from the start: use
`make token as=admin`. The flag can only be set in the database. In production, let the first admin
sign in and call `/me`, then use the `id` it returns:

```sql
UPDATE users SET is_admin = true WHERE id = '<id from /me>';
```

To use the token in `/docs`, choose **Authorize** and paste it. Tokens expire after a few minutes.

### Change the API

With the scheduler running:

```sh
# 1. edit services/api/api.yaml
make generate
# 2. update the frontend's API client:
make client
# 3. only if a model changed:
make migration m="add phone"      # review the new file
make migrate
# 4. only without hot reload:
make up
```

Run `make lint`, `make test` and `make test-api` before you push.

### Test the API

`make test-api` starts a temporary copy of everything, runs the [Tavern](https://tavern.readthedocs.io)
tests from `tests/api` in their own container, and stops. Its database lives in memory, so every run
starts empty. It uses no ports, so it can run next to `make up`. GitHub runs the same command on every pull request.

This setup is for local use only. In production, set `OIDC_ISSUER` and `OIDC_AUDIENCE` to the real
provider.

## Adding a service

1. Create `services/<name>/` with its own `pyproject.toml` (`[project] name = "<name>"`)
   and code under `services/<name>/src/<name>/`.
2. Add the service's import package to `known-first-party` under `[tool.ruff.lint.isort]`
   in the root `pyproject.toml`.
3. Run `uv lock` from the repository root. The `services/*` glob picks the new member up.

## Pre-commit hooks

Install [pre-commit](https://pre-commit.com) once:

```sh
pipx install pre-commit   # or: uv tool install pre-commit
pre-commit install
pre-commit run --all-files
```

Run `pre-commit autoupdate` to bump the pinned hook versions.

### What the hooks cover

- **General hygiene** (`pre-commit-hooks`): whitespace, line endings, YAML/JSON/TOML validity, merge conflicts, case conflicts, large files (over 1000 KB, lockfiles exempt), private keys, executables without shebangs, leftover debugger statements.
- **Python** (`ruff`): `ruff-check --fix` then `ruff-format`.
- **Docker** (`hadolint`): Dockerfile linting via a prebuilt hadolint binary, so no Docker daemon is needed.
- **Web** (`prettier`): JS/TS/CSS/JSON/Markdown/YAML formatting. Lockfiles are excluded.

### Caveats

- Hooks only run locally after `pre-commit install`. Nothing enforces them without CI.
- The prettier hook pins its own prettier version. Match it to the app's prettier and plugins once an app exists.
- `check-yaml` only checks the syntax, because Tavern and Compose use custom tags.
- ESLint is not in the shared config: Next.js ESLint needs the app's installed `eslint-config-next`. Add it per app as a local hook, for example:

```yaml
- repo: local
  hooks:
    - id: eslint
      name: eslint
      entry: npm --prefix services/frontend run lint
      language: system
      files: ^services/frontend/
      pass_filenames: false
```
