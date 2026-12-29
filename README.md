# scheduler

Scheduler project repository. This repo currently holds only shared tooling configuration (pre-commit hooks and ignore rules).

## Setup

Install [pre-commit](https://pre-commit.com) once:

```sh
pipx install pre-commit   # or: uv tool install pre-commit
pre-commit install
pre-commit run --all-files
```

Run `pre-commit autoupdate` to bump the pinned hook versions.

## What the hooks cover

- **General hygiene** (`pre-commit-hooks`): whitespace, line endings, YAML/JSON/TOML validity, merge conflicts, case conflicts, large files (over 1000 KB, lockfiles exempt), private keys, executables without shebangs, leftover debugger statements.
- **Python** (`ruff`): `ruff-check --fix` then `ruff-format`.
- **Docker** (`hadolint`): Dockerfile linting via a prebuilt hadolint binary, so no Docker daemon is needed.
- **Web** (`prettier`): JS/TS/CSS/JSON/Markdown/YAML formatting. Lockfiles are excluded.

## Caveats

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
