"""FastAPI application for the scheduler API service."""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import FastAPI
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import create_async_engine

from api.generated import router
from api.generated.auth import CurrentUser
from fastendpoints import FastEndpoints, OIDCAuth

# Only needed when somebody pays, so a missing one would otherwise show up much too late.
PAYMENT_SETTINGS = (
    "SECRET_FIELDS_KEY",
    "PAYMENT_TESTMODE",
    "PUBLIC_URL",
    "MOLLIE_CLIENT_ID",
    "MOLLIE_CLIENT_SECRET",
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Read the settings when the server starts, so that importing the app needs none."""
    if missing := [name for name in PAYMENT_SETTINGS if not os.environ.get(name)]:
        raise RuntimeError(f"Missing settings: {', '.join(missing)}")
    FastEndpoints(
        engine=create_async_engine(os.environ["DATABASE_URL"]),
        auth=OIDCAuth(
            issuer=os.environ["OIDC_ISSUER"],
            audience=os.environ["OIDC_AUDIENCE"],
            discovery_url=os.environ.get("OIDC_DISCOVERY_URL"),
        ),
    ).install(app)
    yield


app = FastAPI(
    title="scheduler-api",
    lifespan=lifespan,
    generate_unique_id_function=lambda route: route.name,  # names the functions in the client
)
app.include_router(router)


class Me(BaseModel):
    id: UUID
    email: str | None
    is_admin: bool


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness check."""
    return {"status": "ok"}


@app.get("/me", tags=["users"])
async def me(user: CurrentUser) -> Me:
    """The signed-in user."""
    return Me(id=user.id, email=user.email, is_admin=user.is_admin)
