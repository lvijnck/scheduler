"""The only file that talks to Mollie. Every call gets the token of one tenant's own account."""

import os
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import NamedTuple

import httpx
from fastapi import HTTPException
from mollie import ClientSDK, models

# Methods where the result is known within an hour, because the time is held that long.
METHODS = ["ideal", "bancontact", "creditcard"]
CHECKOUT_STATUSES = {"open", "pending", "paid", "failed", "canceled", "expired"}


class Revoked(Exception):
    """Mollie no longer accepts this account's tokens."""


class Tokens(NamedTuple):
    access: str
    refresh: str
    expires_at: datetime


class NewPayment(NamedTuple):
    id: str
    status: str
    checkout_url: str


def testmode() -> bool:
    return os.environ["PAYMENT_TESTMODE"].lower() != "false"  # a typo never takes real money


def _client(token: str | None = None, **settings: str | bool) -> ClientSDK:
    return ClientSDK(
        security=models.Security(o_auth=token) if token else None,
        server_url=os.environ.get("MOLLIE_API_URL") or None,
        timeout_ms=10_000,
        retry_config=None,
        **settings,
    )


@contextmanager
def _errors(revoked: int) -> Iterator[None]:
    """Turn Mollie's errors into our own. `revoked` is its status for a refused token."""
    try:
        yield
    except models.ClientError as error:
        if error.status_code == revoked:
            raise Revoked from error
        raise HTTPException(503, "The payment provider refused the request") from error
    except httpx.HTTPError as error:
        raise HTTPException(503, "The payment provider is not available") from error


def _app() -> dict[str, str]:
    return {
        "username": os.environ["MOLLIE_CLIENT_ID"],
        "password": os.environ["MOLLIE_CLIENT_SECRET"],
    }


async def _tokens(**grant: str) -> Tokens:
    with _errors(revoked=400):  # a 401 would mean that our own client ID or secret is wrong
        async with _client() as client:
            answer = await client.oauth.generate_async(security=_app(), request_body=grant)
    expires_at = datetime.now(UTC) + timedelta(seconds=answer.expires_in)
    # Mollie does not document whether the refresh token changes, so keep the newest.
    return Tokens(answer.access_token, answer.refresh_token or grant["refresh_token"], expires_at)


async def exchange(code: str) -> Tokens:
    """The first tokens of an account, for the code that the owner came back with."""
    return await _tokens(
        grant_type="authorization_code",
        code=code,
        redirect_uri=f"{os.environ['PUBLIC_URL']}/admin/mollie",
    )


async def renew(refresh_token: str) -> Tokens:
    return await _tokens(grant_type="refresh_token", refresh_token=refresh_token)


async def revoke(refresh_token: str) -> None:
    """Also ends every access token that was made with it."""
    with _errors(revoked=400):
        async with _client() as client:
            body = {"token_type_hint": "refresh_token", "token": refresh_token}
            await client.oauth.revoke_async(security=_app(), request_body=body)


async def account(token: str) -> tuple[str, str]:
    """The ID and name of the company."""
    with _errors(revoked=401):
        async with _client(token) as client:
            organization = await client.organizations.get_current_async()
    return organization.id, organization.name


async def profiles(token: str) -> dict[str, str]:
    """The names of the account's profiles (its shops or websites), by ID."""
    with _errors(revoked=401):
        async with _client(token) as client:
            page = await client.profiles.list_async(limit=250)
    return {p.id: p.name for p in page.result.embedded.profiles if p.status != "blocked"}


async def can_receive_payments(token: str) -> bool:
    """Whether Mollie has checked the company. Test payments do not need that."""
    if testmode():
        return True
    with _errors(revoked=401):
        async with _client(token) as client:
            return (await client.onboarding.get_async()).can_receive_payments


async def create_payment(
    token: str,
    profile_id: str,
    *,
    key: str,
    cents: int,
    description: str,
    return_url: str,
    webhook_url: str,
) -> NewPayment:
    """Start a payment. The same key always gives the same payment."""
    with _errors(revoked=401):
        async with _client(token, profile_id=profile_id, testmode=testmode()) as client:
            payment = await client.payments.create_async(
                idempotency_key=key,
                payment_request={
                    "amount": {"currency": "EUR", "value": f"{cents // 100}.{cents % 100:02}"},
                    "description": description,
                    "redirect_url": return_url,
                    "webhook_url": webhook_url,
                    "method": METHODS,
                },
            )
    return NewPayment(payment.id, _status(payment), payment.links.checkout.href)


async def payment_status(token: str, payment_id: str) -> str:
    with _errors(revoked=401):
        async with _client(token) as client:
            return _status(
                await client.payments.get_async(payment_id=payment_id, testmode=testmode())
            )


def _status(payment: models.PaymentResponse) -> str:
    status = str(getattr(payment.status, "value", payment.status))
    return status if status in CHECKOUT_STATUSES else "pending"  # such as "authorized"
