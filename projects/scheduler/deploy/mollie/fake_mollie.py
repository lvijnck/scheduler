"""A small copy of the parts of Mollie that we use, for the tests and `make up`.

It keeps everything in memory. Each code that an owner connects with is an account of its own.
A code with "two-profiles" gives two profiles, and every other code gives one.
"""

import base64
import html
import os
import urllib.request
from collections.abc import Iterator
from itertools import count
from typing import Annotated
from urllib.parse import urlencode

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

# Where browsers can reach this, and where this can reach the website (they differ in Docker).
URL = os.environ.get("FAKE_MOLLIE_URL", "http://localhost:8400")
WEBSITE = os.environ.get("FAKE_MOLLIE_WEBSITE")
LINK = {"href": "https://docs.mollie.com", "type": "text/html"}

app = FastAPI(title="Fake Mollie")
numbers: Iterator[int] = count(1)
revoked: set[str] = set()  # accounts. Others stay valid, also after a restart of this service
payments: dict[str, dict] = {}
by_key: dict[tuple[str, str], str] = {}  # the payment for an account's idempotency key


@app.exception_handler(HTTPException)
async def refuse(request: Request, error: HTTPException) -> JSONResponse:
    body = {
        "status": error.status_code,
        "title": "Error",
        "detail": str(error.detail),
        "_links": {"documentation": LINK},
    }
    return JSONResponse(body, error.status_code, media_type="application/hal+json")


def hal(body: dict, status: int = 200) -> JSONResponse:
    return JSONResponse(body, status, media_type="application/hal+json")


def signed_in(authorization: Annotated[str, Header()] = "") -> str:
    account = authorization.removeprefix("Bearer access_").rpartition("_")[0]
    if not account or account in revoked:
        raise HTTPException(401, "Missing or revoked access token")
    return account


Account = Annotated[str, Depends(signed_in)]


def page(title: str, buttons: list[tuple[str, str, str]]) -> HTMLResponse:
    forms = "".join(
        f'<form method="{method}" action="{html.escape(action)}"><button>{text}</button></form>'
        for text, method, action in buttons
    )
    return HTMLResponse(f"<title>Fake Mollie</title><h1>{html.escape(title)}</h1>{forms}")


@app.get("/oauth2/authorize")
def authorize(redirect_uri: str, state: str) -> HTMLResponse:
    return page(
        "Fake Mollie: connect an account",
        [
            ("Approve, with one profile", "post", f"/approve?{urlencode(locals())}"),
            (
                "Approve, with two profiles",
                "post",
                f"/approve?{urlencode({**locals(), 'kind': 'two-profiles'})}",
            ),
            ("Refuse", "post", f"/approve?{urlencode({**locals(), 'kind': 'refuse'})}"),
        ],
    )


@app.post("/approve")
def approve(redirect_uri: str, state: str, kind: str = "shop") -> RedirectResponse:
    answer = {"error": "access_denied"} if kind == "refuse" else {"code": f"{kind}{next(numbers)}"}
    return RedirectResponse(f"{redirect_uri}?{urlencode({**answer, 'state': state})}", 303)


@app.post("/oauth2/tokens")
async def tokens(request: Request, authorization: Annotated[str, Header()] = "") -> JSONResponse:
    if not base64.b64decode(authorization.removeprefix("Basic ")).startswith(b"app_"):
        raise HTTPException(401, "Unknown app")
    body = await request.json()
    account = body.get("code") or body["refresh_token"].removeprefix("refresh_")
    if account.startswith("wrong"):
        return JSONResponse({"error": "invalid_grant"}, 400)
    if "code" in body:
        revoked.discard(account)
    token = f"access_{account}_{next(numbers)}"
    return JSONResponse(
        {
            "access_token": token,
            "refresh_token": f"refresh_{account}",
            "expires_in": 3600,
            "token_type": "bearer",
            "scope": "payments.read payments.write",
        }
    )


@app.delete("/oauth2/tokens", status_code=204)
async def revoke(request: Request) -> None:
    revoked.add((await request.json())["token"].removeprefix("refresh_"))


@app.get("/v2/organizations/me")
def organization(account: Account) -> JSONResponse:
    return hal(
        {
            "resource": "organization",
            "id": f"org_{account}",
            "name": f"Fake company {account}",
            "email": "shop@example.com",
            "locale": "nl_BE",
            "_links": {"self": LINK, "documentation": LINK},
        }
    )


@app.get("/v2/onboarding/me")
def onboarding(account: Account) -> JSONResponse:
    return hal(
        {
            "resource": "onboarding",
            "name": account,
            "status": "completed",
            "canReceivePayments": True,
            "canReceiveSettlements": True,
            "signedUpAt": "2027-01-01T10:00:00+00:00",
            "_links": {"self": LINK, "documentation": LINK},
        }
    )


@app.get("/v2/profiles")
def profiles(account: Account) -> JSONResponse:
    names = ["Webshop", "Events"] if "two-profiles" in account else ["Webshop"]
    found = [
        {
            "resource": "profile",
            "id": f"pfl_{account}_{number}",
            "mode": "test",
            "name": name,
            "website": "https://example.com",
            "email": "shop@example.com",
            "phone": "+3211000000",
            "businessCategory": "OTHER_MERCHANDISE",
            "status": "verified",
            "createdAt": "2027-01-01T10:00:00+00:00",
            "_links": {"self": LINK},
        }
        for number, name in enumerate(names, 1)
    ]
    return hal(
        {
            "count": len(found),
            "_embedded": {"profiles": found},
            "_links": {"self": LINK, "previous": None, "next": None, "documentation": LINK},
        }
    )


@app.post("/v2/payments")
async def create_payment(
    request: Request, account: Account, idempotency_key: Annotated[str, Header()]
) -> JSONResponse:
    body = await request.json()
    if not body["profileId"].startswith(f"pfl_{account}_") or body["testmode"] is not True:
        raise HTTPException(422, "Wrong profile, or not in test mode")
    id = by_key.setdefault((account, idempotency_key), f"tr_{next(numbers)}")
    payments.setdefault(id, {"account": account, "status": "open", **body})
    return hal(describe(id), 201)


@app.get("/v2/payments/{id}")
def get_payment(id: str, account: Account) -> JSONResponse:
    if id not in payments or payments[id]["account"] != account:
        raise HTTPException(404, "No payment exists with this ID")
    return hal(describe(id))


def describe(id: str) -> dict:
    payment = payments[id]
    checkout = {"href": f"{URL}/checkout/{id}", "type": "text/html"}
    return {
        "resource": "payment",
        "id": id,
        "mode": "test",
        "description": payment["description"],
        "amount": payment["amount"],
        "sequenceType": "oneoff",
        "profileId": payment["profileId"],
        "status": payment["status"],
        "createdAt": "2027-01-01T10:00:00+00:00",
        "_links": {"self": LINK, "dashboard": LINK}
        | ({"checkout": checkout} if payment["status"] == "open" else {}),
    }


@app.get("/checkout/{id}")
def checkout(id: str) -> Response:
    payment = payments[id]
    if payment["status"] != "open":
        return RedirectResponse(payment["redirectUrl"], 303)
    statuses = ("paid", "failed", "canceled", "expired", "open")
    return page(
        f"{payment['description']}: {payment['amount']['value']} EUR",
        [(status, "post", f"/checkout/{id}/{status}") for status in statuses],
    )


@app.post("/checkout/{id}/{status}")
def pay(id: str, status: str) -> RedirectResponse:
    """What a guest does on Mollie's page. It calls the webhook and sends the guest back."""
    payment = payments[id]
    payment["status"] = status
    url = payment["webhookUrl"]
    if WEBSITE:
        url = WEBSITE + "/api/" + url.split("/api/", 1)[1]
        try:
            data = urlencode({"id": id}).encode()
            urllib.request.urlopen(url, data, timeout=10).close()
        except OSError as error:  # the real one tries again later
            print(f"The webhook {url} failed: {error}")
    return RedirectResponse(payment["redirectUrl"], 303)
