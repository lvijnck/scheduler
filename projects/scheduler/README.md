# scheduler

An online booking system: a FastAPI service and a Next.js frontend. Run every command below in this directory.

## Layout

```
Makefile           # all common commands
pyproject.toml     # the scheduler's uv workspace, and the settings for ruff and pytest
uv.lock            # versions of all Python dependencies
adr/               # decisions, one directory per topic
deploy/            # Docker Compose files and the local Keycloak setup
services/
  api/             # FastAPI service (see services/api/README.md)
  frontend/        # Next.js frontend (see services/frontend/CLAUDE.md)
  tavern/          # Tavern tests for the running API
```

The API is generated with [fastendpoints](../../packages/fastendpoints/README.md), a package that all projects
in this repository share.

## Getting started

You need Docker, and for development also uv, Python 3.12 and Node.js 26 or newer. Run `make` to see every
command.

```sh
make up       # start everything in the background, with hot reload
make down     # stop, and keep the database
```

| What                                 | Where                                        |
| ------------------------------------ | -------------------------------------------- |
| Frontend                             | http://localhost:3001                        |
| API documentation                    | http://localhost:8000/docs                   |
| Keycloak, the local sign-in provider | http://localhost:8180 (`admin` / `admin`)    |
| A fake Mollie, to connect and pay    | http://localhost:8400                        |
| Postgres                             | `localhost:5432` (`scheduler` / `scheduler`) |

The first time, `make up` also runs the API tests, so that you have some data to start with: a company with two
locations and some bookings, and an empty second company. A new database gets it again.

A tenant's booking page is at `http://localhost:3001/<tenant id>/book`, in Dutch or English. It needs a location with opening
slots, and an activity linked to a resource there. To find one, run this in `make psql`:

```sql
SELECT id, name FROM tenants;
```

Payments go to a small fake Mollie, where you choose whether a payment succeeds. To try the real one in test mode, set
`MOLLIE_CLIENT_ID` and `MOLLIE_CLIENT_SECRET`, set `MOLLIE_API_URL` and `MOLLIE_AUTHORIZE_URL` to nothing, and set
`PUBLIC_URL` to a tunnel to port 3001, because Mollie refuses `localhost`. Signing in to the admin panel through that
tunnel also needs its address in `deploy/keycloak`.

The ports are fixed in `deploy/docker-compose.yml`. To use another database password, set `DB_PASSWORD`
(letters and digits) before the first `make up`. Postgres only reads it when it creates the database.

Saved code changes show up in the API and the frontend by themselves. Run `make up` again after changing
dependencies or adding a migration. A new page folder in the frontend can give a 404 until you restart it:
`docker restart scheduler-frontend-1`.

The admin panel is at `http://localhost:3001/admin`. Sign in as `owner@example.com` with password `password`; the other
test users are below. After pulling a change to `deploy/keycloak`, run `make down` and `make up`, because Keycloak
only reads it when its container is created.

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
```

Run `make lint`, `make test` and `make test-api` before you push.

### Test the API

`make test-api` starts a temporary copy of everything, runs the [Tavern](https://tavern.readthedocs.io)
tests from `services/tavern` in their own container, and stops. Its database lives in memory, so every run
starts empty. It uses no ports, so it can run next to `make up`. GitHub runs the same command on every pull request.

This setup is for local use only. In production, set `OIDC_ISSUER` and `OIDC_AUDIENCE` of the API to the real
provider. The frontend needs these for the admin panel:

| Variable                                      | What                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| `AUTH_URL`                                    | The public address of the website, starting with `https`                     |
| `AUTH_SECRET`                                 | Encrypts the session cookie. Make one with `openssl rand -base64 33`         |
| `AUTH_KEYCLOAK_ISSUER`                        | The same as `OIDC_ISSUER`                                                    |
| `AUTH_KEYCLOAK_ID` and `AUTH_KEYCLOAK_SECRET` | The client, with `<AUTH_URL>/api/auth/callback/keycloak` as redirect address |
| `KEYCLOAK_INTERNAL_URL`                       | Optional. Only if the server reaches Keycloak at another address             |

## Adding a Python service

1. Create `services/<name>/` with its own `pyproject.toml` (`[project] name = "<name>"`)
   and code under `services/<name>/src/<name>/`.
2. Add it in `pyproject.toml` to `members`, `testpaths` and `known-first-party`.
3. Run `uv lock`.
