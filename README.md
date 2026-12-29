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
- `check-yaml` rejects custom tags such as `!reference` and `!Ref`.
- ESLint is not in the shared config: Next.js ESLint needs the app's installed `eslint-config-next`. Add it per app as a local hook, for example:

```yaml
- repo: local
  hooks:
    - id: eslint
      name: eslint
      entry: npm --prefix apps/web run lint
      language: system
      files: ^apps/web/
      pass_filenames: false
```
