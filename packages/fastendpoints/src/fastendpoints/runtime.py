"""Shared code that generated endpoints import."""

from collections.abc import AsyncIterator
from typing import Annotated, Any, NoReturn
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlmodel import SQLModel, select
from sqlmodel.ext.asyncio.session import AsyncSession

from fastendpoints.auth import OIDCAuth

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s",
    "pk": "pk_%(table_name)s",
}
UNIQUE_VIOLATION = "23505"


class FastEndpoints:
    def __init__(self, engine: AsyncEngine, auth: OIDCAuth):
        self.engine = engine
        self.auth = auth

    def install(self, app: FastAPI) -> None:
        app.state.fastendpoints = self


async def _session(request: Request) -> AsyncIterator[AsyncSession]:
    engine = request.app.state.fastendpoints.engine
    async with AsyncSession(engine, expire_on_commit=False) as session:
        yield session


Database = Annotated[AsyncSession, Depends(_session)]


def not_found() -> NoReturn:
    raise HTTPException(404, "Not found")


async def one_or_404(db: AsyncSession, query: Any) -> Any:
    row = (await db.exec(query)).first()
    if row is None:
        not_found()
    return row


async def flush(db: AsyncSession) -> None:
    """Send pending changes to the database, without committing them."""
    try:
        await db.flush()
    except IntegrityError as error:
        await db.rollback()
        if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
            raise HTTPException(409, "Already exists") from error
        raise HTTPException(409, "A related row is missing or still in use") from error


async def save(db: AsyncSession, row: SQLModel) -> None:
    db.add(row)
    await flush(db)
    await db.refresh(row)  # loads values set by the database


async def require_ref(db: AsyncSession, model: Any, id: UUID | None, field: str) -> None:
    if id is not None and await db.get(model, id) is None:
        error = {"type": "unknown_reference", "loc": ("body", field), "msg": "Does not exist"}
        raise RequestValidationError([{**error, "input": str(id)}])


def ordered(query: Any, model: Any, sort: str) -> Any:
    column = getattr(model, sort.removeprefix("-"))
    # The id makes the order stable, so rows do not move between pages.
    return query.order_by(column.desc() if sort.startswith("-") else column, model.id)


async def find_or_create_user(db: AsyncSession, model: Any, key: str, values: dict) -> Any:
    query = select(model).where(getattr(model, key) == values[key])
    user = (await db.exec(query)).first()
    if user is None:
        user = model(**values)
        db.add(user)
        try:
            await db.commit()
        except IntegrityError:  # a parallel first request created the user
            await db.rollback()
            user = (await db.exec(query)).one()
    return user


def text_claim(claims: dict[str, Any], name: str) -> str | None:
    value = claims.get(name)
    return value if isinstance(value, str) else None
