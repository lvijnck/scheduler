"""Shared code that generated endpoints import."""

import time
from collections import Counter
from collections.abc import AsyncIterator, Awaitable, Callable
from math import ceil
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
NOT_NULL_VIOLATION = "23502"
UNIQUE_VIOLATION = "23505"
CHECK_VIOLATION = "23514"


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
        state = getattr(error.orig, "sqlstate", None)
        if state == NOT_NULL_VIOLATION:
            raise  # requests are validated, so this is a bug, such as in a before_save function
        if state == UNIQUE_VIOLATION:
            raise HTTPException(409, "Already exists") from error
        if state == CHECK_VIOLATION:
            raise HTTPException(422, "These values are not possible together") from error
        raise HTTPException(409, "A related row is missing or still in use") from error


async def save(db: AsyncSession, row: SQLModel) -> None:
    db.add(row)
    await flush(db)
    await db.refresh(row)  # loads values set by the database


def rate_limit(requests: int, seconds: int) -> Callable[[Request], Awaitable[None]]:
    """Dependency that limits how many requests each IP address may make per window."""
    # shortcut: counts per process and per full address. Use shared storage such as Redis when
    # running several processes, and group IPv6 by /64 if someone rotates addresses.
    counts: Counter[str] = Counter()
    window = 0

    async def check(request: Request) -> None:
        nonlocal window
        now = time.monotonic()
        if window != (window := int(now // seconds)):
            counts.clear()
        client = request.client.host if request.client else ""
        counts[client] += 1
        if counts[client] > requests:
            wait = {"Retry-After": str(ceil(seconds - now % seconds))}
            raise HTTPException(429, "Too many requests", headers=wait)

    return check


async def require_ref(
    db: AsyncSession, model: Any, id: UUID | None, field: str, **scope: UUID
) -> Any:
    """The row that a request refers to, which must be in the given scope."""
    if id is None:
        return None
    limits = [getattr(model, name) == value for name, value in scope.items()]
    row = (
        await db.exec(select(model).where(model.id == id, model.deleted.is_(False), *limits))
    ).first()
    if row is None:
        error = {"type": "unknown_reference", "loc": ("body", field), "msg": "Does not exist"}
        raise RequestValidationError([{**error, "input": str(id)}])
    return row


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
