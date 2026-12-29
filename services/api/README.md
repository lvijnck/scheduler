# api

FastAPI service for the scheduler. It is a member of the repository's uv workspace.

## Run

From the repository root:

```sh
uv sync
uv run --package api api                      # serves on http://127.0.0.1:8000
uv run uvicorn api.main:app --reload          # development server with auto-reload
```

Endpoints:

- `GET /health` returns `{"status": "ok"}`.

## Test

```sh
uv run pytest services/api
```
