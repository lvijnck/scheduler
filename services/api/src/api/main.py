"""FastAPI application for the scheduler API service."""

import os
from uuid import UUID

from fastapi import FastAPI
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import create_async_engine

from api.generated import router
from api.generated.auth import CurrentUser
from fastendpoints import FastEndpoints, OIDCAuth

app = FastAPI(
    title="scheduler-api",
    generate_unique_id_function=lambda route: route.name,  # names the functions in the client
)
FastEndpoints(
    engine=create_async_engine(os.environ["DATABASE_URL"]),
    auth=OIDCAuth(
        issuer=os.environ["OIDC_ISSUER"],
        audience=os.environ["OIDC_AUDIENCE"],
        discovery_url=os.environ.get("OIDC_DISCOVERY_URL"),
    ),
).install(app)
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
