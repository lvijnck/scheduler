# scheduler

Python services for the scheduler, managed as a [uv](https://docs.astral.sh/uv/) workspace.

## Layout

```
pyproject.toml     # workspace root: members, shared dev tools (pytest, httpx2, ruff)
uv.lock            # single lockfile for the whole workspace
services/
  api/             # FastAPI service (see services/api/README.md)
```

## Getting started

Requires uv and Python 3.12 or newer.

```sh
uv sync                        # create .venv with all workspace members and dev tools
uv run pytest                  # run every service's tests
uv run ruff check .            # lint
uv run ruff format --check .   # check formatting
```

## Adding a service

1. Create `services/<name>/` with its own `pyproject.toml` (`[project] name = "<name>"`)
   and code under `services/<name>/src/<name>/`.
2. Add the service's import package to `known-first-party` under `[tool.ruff.lint.isort]`
   in the root `pyproject.toml`.
3. Run `uv lock` from the repository root. The `services/*` glob picks the new member up.
