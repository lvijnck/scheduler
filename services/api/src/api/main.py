"""FastAPI application for the scheduler API service."""

from fastapi import FastAPI

app = FastAPI(title="scheduler-api")


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness check."""
    return {"status": "ok"}
