# Build from the repository root, because it needs packages/:
#   docker build -f projects/scheduler/services/api/Dockerfile .
# The folders have the same relative places as in the repository, so paths in pyproject.toml work.
FROM python:3.12-slim

# curl is for the health check in docker-compose.yml.
# hadolint ignore=DL3008
RUN apt-get update \
    && apt-get install --yes --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_NO_DEV=1 UV_PYTHON_DOWNLOADS=never \
    PATH=/app/projects/scheduler/.venv/bin:$PATH

# Dependencies first, so code changes do not reinstall them.
WORKDIR /app/projects/scheduler
COPY projects/scheduler/pyproject.toml projects/scheduler/uv.lock ./
COPY packages/fastendpoints/pyproject.toml /app/packages/fastendpoints/
COPY projects/scheduler/services/api/pyproject.toml services/api/
RUN uv sync --frozen --package api --no-install-local

COPY packages /app/packages
COPY projects/scheduler/services/api services/api
RUN uv sync --frozen --package api

USER 1000
WORKDIR /app/projects/scheduler/services/api
EXPOSE 8000
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
