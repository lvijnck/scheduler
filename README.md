# scheduler

Python services and packages for the scheduler, managed as a [uv](https://docs.astral.sh/uv/) workspace.

## Layout

```
pyproject.toml     # workspace root: members, shared dev tools (pytest, httpx2, ruff)
uv.lock            # single lockfile for the whole workspace
conftest.py        # test fixtures shared by all members
adr/               # decisions, one directory per topic
packages/
  fastendpoints/   # generates a FastAPI API from YAML (see packages/fastendpoints/README.md)
services/
  api/             # FastAPI service (see services/api/README.md)
```

## Getting started

Requires uv, Python 3.12 or newer, and Docker (the tests start a temporary Postgres).

```sh
uv sync --all-packages         # create .venv with all workspace members and dev tools
uv run pytest                  # run all tests
uv run ruff check .            # lint
uv run ruff format --check .   # check formatting
```

## Adding a service

1. Create `services/<name>/` with its own `pyproject.toml` (`[project] name = "<name>"`)
   and code under `services/<name>/src/<name>/`.
2. Add the service's import package to `known-first-party` under `[tool.ruff.lint.isort]`
   in the root `pyproject.toml`.
3. Run `uv lock` from the repository root. The `services/*` glob picks the new member up.
