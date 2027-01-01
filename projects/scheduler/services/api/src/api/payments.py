"""Connecting a tenant's Mollie account, and paying for a booking."""

import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from uuid import uuid5
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from api import mollie
from api.bookings import is_held, lock_location, taken
from api.generated.models.activity import Activity
from api.generated.models.booking import Booking
from api.generated.models.location import Location
from api.generated.models.payment import Payment
from api.generated.models.payment_connection import PaymentConnection
from api.generated.models.tenant import Tenant
from fastendpoints.runtime import Database

logger = logging.getLogger(__name__)
FINAL = {"paid", "failed", "canceled", "expired"}


# Connecting


async def connect(db: Database, connection: PaymentConnection, tenant: Tenant) -> None:
    """Exchange the owner's code for tokens, and look up the account."""
    if await _connection(db, tenant):
        raise HTTPException(409, "Disconnect the current account first")
    try:
        _keep(connection, await mollie.exchange(connection.code))
    except mollie.Revoked as error:
        raise HTTPException(422, "The code is wrong or has expired") from error
    token = connection.access_token
    connection.account_id, connection.account_name = await mollie.account(token)
    found = await mollie.profiles(token)
    if len(found) == 1:
        connection.profile_id = next(iter(found))
    await _update_tenant(connection, tenant, token)


async def choose_profile(db: Database, connection: PaymentConnection, tenant: Tenant) -> None:
    token = await _own_token(connection)
    if connection.profile_id not in await mollie.profiles(token):
        raise HTTPException(422, "This profile does not belong to the account")
    await _update_tenant(connection, tenant, token)


async def refresh(db: Database, payment_connection: PaymentConnection, tenant: Tenant) -> bool:
    """Ask Mollie again whether the tenant can receive payments."""
    try:
        token = await _own_token(payment_connection)
        await _update_tenant(payment_connection, tenant, token)
    except mollie.Revoked:
        payment_connection.broken = True
        tenant.can_receive_payments = False
    return tenant.can_receive_payments


async def disconnect(db: Database, connection: PaymentConnection, tenant: Tenant) -> None:
    tenant.can_receive_payments = False
    same_account = select(PaymentConnection.id).where(
        PaymentConnection.account_id == connection.account_id,
        PaymentConnection.id != connection.id,
    )
    if (await db.exec(same_account)).first():
        return  # revoking would end their access too
    try:
        await mollie.revoke(connection.refresh_token)
    except (mollie.Revoked, HTTPException):
        # The owner must always be able to leave. We forget the tokens either way.
        logger.warning("Could not revoke the tokens of connection %s", connection.id)


async def profiles(
    db: Database, payment_connection: PaymentConnection, tenant: Tenant
) -> list[dict[str, str]]:
    async with _token(db, payment_connection) as token:
        found = await mollie.profiles(token)
    return [{"id": id, "name": name} for id, name in found.items()]


async def _update_tenant(connection: PaymentConnection, tenant: Tenant, token: str) -> None:
    allowed = await mollie.can_receive_payments(token)
    tenant.can_receive_payments = allowed and connection.profile_id is not None


async def _connection(db: Database, tenant: Tenant) -> PaymentConnection | None:
    query = select(PaymentConnection).where(PaymentConnection.tenant_id == tenant.id)
    return (await db.exec(query)).first()


# Tokens


def _keep(connection: PaymentConnection, tokens: mollie.Tokens) -> None:
    connection.access_token = tokens.access
    connection.refresh_token = tokens.refresh
    connection.access_token_expires_at = tokens.expires_at


async def _own_token(connection: PaymentConnection) -> str:
    """The access token, for code that already has the connection's row locked."""
    if connection.access_token_expires_at < datetime.now(UTC) + timedelta(minutes=5):
        _keep(connection, await mollie.renew(connection.refresh_token))
    return connection.access_token


@asynccontextmanager
async def _token(db: Database, connection: PaymentConnection) -> AsyncIterator[str]:
    """The access token. If Mollie refuses it, this marks the connection as broken."""
    try:
        if connection.access_token_expires_at < datetime.now(UTC) + timedelta(minutes=5):
            # In its own transaction: a new token must be kept, also if the request fails later.
            async with AsyncSession(db.bind, expire_on_commit=False) as own:
                # The lock lets one request renew it, and the others use the result.
                query = select(PaymentConnection).where(PaymentConnection.id == connection.id)
                connection = (await own.exec(query.with_for_update())).one()
                await _own_token(connection)
                await own.commit()
        yield connection.access_token
    except mollie.Revoked as error:
        async with AsyncSession(db.bind) as own:
            broken = await own.get_one(PaymentConnection, connection.id, with_for_update=True)
            broken.broken = True
            (await own.get_one(Tenant, connection.tenant_id)).can_receive_payments = False
            await own.commit()
        raise HTTPException(503, "The payment provider no longer accepts this account") from error


async def _token_source(db: Database, tenant: Tenant) -> PaymentConnection:
    connection = await _connection(db, tenant)
    if connection is None or connection.broken:
        raise HTTPException(503, "This company has no connected payment account")
    return connection


# Paying


async def start(db: Database, payment: Payment, booking: Booking, tenant: Tenant) -> None:
    """Create the payment at Mollie, for a booking that is held and has its details."""
    # Nobody can change the price meanwhile, and a second request waits and is then refused.
    await db.refresh(booking, with_for_update=True)
    if (await db.exec(select(Payment.id).where(Payment.booking_id == booking.id))).first():
        raise HTTPException(409, "This booking already has a payment")
    if not (is_held(booking) and booking.name and booking.email and booking.price):
        raise HTTPException(409, "This booking cannot be paid")
    connection = await _token_source(db, tenant)
    if connection.profile_id is None:
        raise HTTPException(503, "This company cannot receive payments yet")

    location = await db.get_one(Location, booking.location_id)
    activity = await db.get_one(Activity, booking.activity_id)
    starts = booking.starts_at.astimezone(ZoneInfo(location.timezone.name))
    description = f"{activity.name}, {starts:%d-%m-%Y %H:%M} ({booking.id})"[-255:]
    website = os.environ["PUBLIC_URL"]
    payment.amount_cents = round(booking.price * 100)
    # If Mollie's answer gets lost, a second try gives the same payment. With the same ID, the
    # addresses that Mollie got the first time still work.
    payment.id = uuid5(booking.id, "payment")
    async with _token(db, connection) as token:
        created = await mollie.create_payment(
            token,
            connection.profile_id,
            key=str(uuid5(booking.id, f"{description} {payment.amount_cents}")),
            cents=payment.amount_cents,
            description=description,
            return_url=f"{website}/{tenant.id}/book/paid/{payment.id}",
            webhook_url=f"{website}/api/tenants/{tenant.id}/payments/{payment.id}/webhook",
        )
    payment.provider_payment_id = created.id
    payment.payment_status = created.status
    payment.checkout_url = created.checkout_url


async def check(db: Database, payment: Payment, tenant: Tenant) -> dict[str, str | datetime]:
    """Request the status from Mollie, and confirm or cancel the booking."""
    if payment.payment_status not in FINAL:
        async with _token(db, await _token_source(db, tenant)) as token:
            payment.payment_status = await mollie.payment_status(token, payment.provider_payment_id)
        if payment.payment_status in FINAL:
            await _settle(db, payment)
    booking = await db.get_one(Booking, payment.booking_id)
    location = await db.get_one(Location, booking.location_id)
    return {
        "payment_status": payment.payment_status,
        "booking_status": booking.status,
        "starts_at": booking.starts_at,
        "timezone": location.timezone.name,
    }


async def _settle(db: Database, payment: Payment) -> None:
    booking = await db.get_one(Booking, payment.booking_id, with_for_update=True)
    if booking.status == "cancelled":  # by staff
        payment.lost_booking = payment.payment_status == "paid"
        return
    if payment.payment_status == "paid":
        # The hold may have ended, and then somebody else may have the resource.
        await lock_location(db, booking.location_id)
        free = booking.resource_id not in await taken(db, booking)
        booking.status = "confirmed" if free else "expired"
        payment.lost_booking = not free
    elif booking.status == "held":
        booking.status = "cancelled"
    booking.held_until = None
