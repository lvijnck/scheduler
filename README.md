# Projects

All projects of the business, in one repository.

```
projects/
  jj-dakwerken/    # website of JJ Dakwerken, roofers (see projects/jj-dakwerken/README.md)
  scheduler/       # online booking system (see projects/scheduler/README.md)
packages/
  fastendpoints/   # generates a FastAPI API from YAML (see packages/fastendpoints/README.md)
ruff.toml          # Python style for everything
```

Every project stands on its own: it has its own dependencies, lockfiles, commands, decisions and deployment. Work
from its directory:

```sh
cd projects/scheduler
make               # list all commands
```

## Sharing code

- A project may use `packages/`, but never another project.
- Start new code inside a project. Move it to `packages/` when a second project needs it.
- Packages have no versions: a change reaches every project at once. So run the tests of the projects that use it.

A Python service adds a package by its path, in its `pyproject.toml`:

```toml
[project]
dependencies = ["fastendpoints"]

[tool.uv.sources]
fastendpoints = { path = "../../../../packages/fastendpoints", editable = true }
```

A Dockerfile that needs `packages/` builds from the repository root, like `projects/scheduler/services/api/Dockerfile`.

## Adding a project

1. Create `projects/<name>/` with a `README.md` and a `Makefile`.
2. For Python, add a `pyproject.toml` with its own `[tool.uv.workspace]`, and `extend = "../../ruff.toml"` under
   `[tool.ruff]`. Run `uv lock` there.
3. With Docker Compose, give it its own `name:` and other ports than the other projects.
4. Add `.github/workflows/<name>.yml` that runs when `projects/<name>/**` or `packages/**` changes.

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
      entry: npm --prefix projects/scheduler/services/frontend run lint
      language: system
      files: ^projects/scheduler/services/frontend/
      pass_filenames: false
```
