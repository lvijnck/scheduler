# ADR 0003: Online payments with Mollie

|            |                                                                  |
| ---------- | ---------------------------------------------------------------- |
| **Status** | Proposed                                                         |
| **Date**   | 2027-01-01                                                       |
| **Scope**  | `services/api`, `services/frontend` and `packages/fastendpoints` |

## Summary

Every tenant connects its own Mollie account with a button. Guests then pay online while booking, and the money goes straight to that tenant's account. We never hold money, and no tenant can reach the payments of another.

This builds on the [booking system](../0001-booking-system/README.md). Number 0002 is taken by the proposal for upsells.

## Decisions

| Topic            | Decision                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------- |
| Connecting       | Mollie Connect (OAuth): the owner signs in at Mollie and approves our app                |
| Accounts         | One Mollie account and one Mollie profile per tenant, for all its locations              |
| Who connects     | Owners only                                                                              |
| When guests pay  | The tenant chooses: at the location (default, as now) or online while booking            |
| How much         | The whole price. A booking without a price, or that is free, is confirmed without paying |
| Payment page     | Mollie's own page, so we never see card details                                          |
| Methods          | iDEAL, Bancontact and cards: methods where the result is known within about an hour      |
| Until it is paid | The booking holds its resource for at most 75 minutes                                    |
| Is it paid?      | Only Mollie's API decides. A webhook or a returning guest is just a reason to ask        |
| Refunds          | The full amount, by an owner or manager                                                  |
| Our fee          | None. Mollie can add one per payment later (`applicationFee`)                            |

## Connecting an account

We register one app at Mollie, with one client ID and secret for the whole platform. Tenants never copy a key.

1. The owner clicks **Connect Mollie** in the configuration of the admin panel.
2. The frontend makes a random `state`, keeps it with the tenant in a short-lived, `HttpOnly` cookie, and sends the owner to Mollie.
3. The owner signs in at Mollie, or creates an account there, and approves.
4. Mollie sends them back to one fixed address, `/api/mollie/callback`. The frontend compares `state` with the cookie and passes the code to the API at once, because it expires after 30 seconds.
5. The API checks that this user is an owner of this tenant, exchanges the code for tokens, and stores them encrypted.
6. The API asks which profiles the account has. With more than one, the owner chooses.

Comparing `state` prevents that someone tricks an owner into connecting another person's Mollie account, which would then receive the money.

We ask for these permissions, and no others: `organizations.read`, `profiles.read`, `onboarding.read`, `payments.read`, `payments.write`, `refunds.read` and `refunds.write`. Asking for more later means that every tenant has to connect again, so refunds are included from the start.

A new Mollie account cannot receive money until Mollie has checked the company. The admin panel shows this, and online payment can only be turned on when Mollie reports `canReceivePayments`.

**Disconnecting** turns online payment off, deletes the tokens, and revokes them at Mollie unless another tenant uses the same Mollie account. Old payments stay in our database, but refunds then have to be done in Mollie's own dashboard. If an owner revokes our app at Mollie instead, we notice when a token no longer works, and mark the connection as broken.

| Alternative                                | Why not                                                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Tenants paste their own API key            | Quicker to build. But people copy secrets around, a key has no limited permissions, and we cannot see whether the account is ready |
| One Mollie account for the whole platform  | We would receive other companies' money, and have to pay it out, refund it and answer for it                                       |
| A Mollie account per location              | Needs more setup for every tenant. Add it when a tenant has locations in separate companies                                        |
| Several payment providers behind one layer | Nobody asked for a second one. The code that talks to Mollie is in one file, so it can be added then                               |

## Keeping tenants apart

This is the most important part: a mistake sends money to the wrong company.

- **The tenant picks the token, never the request.** Code that calls Mollie takes a tenant and loads its connection. No function takes a token or a Mollie account from outside.
- **The database enforces it.** `MollieConnection` and `Payment` belong to a tenant, and the foreign key from a payment to its booking includes the tenant, as everywhere else. So a payment can never belong to another tenant's booking.
- **Webhooks find the tenant through our own payment.** The address contains our payment's ID. The ID that Mollie sends must be the one stored on that payment. We then ask Mollie with the token of that payment's tenant.
- **Tokens stay in the API.** They are `hidden` fields, so no response contains them, not even for platform admins. They are not logged either.
- **Tokens are encrypted** with a key from the environment (`MOLLIE_TOKEN_KEYS`), not stored in the database. So a copy of the database alone gives no access to any Mollie account. Several keys can be active at once, to replace one without downtime (`MultiFernet` from `cryptography`, which is already installed).

An access token lasts an hour, and the refresh token does not expire. The API renews the access token a few minutes early, with the connection's row locked, so that two requests do not do it at the same time. Mollie does not document whether the refresh token changes, so we always store the one we get back.

## Models

Both belong to a tenant.

| Model              | Fields                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MollieConnection` | organization_id, organization_name, profile_id, status: `active` or `broken`, and hidden: refresh_token, access_token, access_token_expires_at. One per tenant |
| `Payment`          | booking, amount_cents, status, mollie_id (unique), checkout_url, refund_id and refund_status (optional)                                                        |

`Payment.status` is `new` until Mollie knows the payment, and then uses Mollie's own words: `open`, `pending`, `paid`, `failed`, `canceled` or `expired`.

Existing models change too:

- `Tenant` gets `payment`: `at_location` (default) or `online`.
- `Booking` gets `held_until`, optional. Empty means confirmed. It gets a relation `payments`.
- Cancelling a booking only marks it as deleted, because its payment must stay for the accounts. So `schedule` must now skip deleted bookings, and bookings whose `held_until` has passed.

| Path                                             | For                                                  | Who                        |
| ------------------------------------------------ | ---------------------------------------------------- | -------------------------- |
| `/tenants/{tenant_id}/payments`                  | List of payments, with filters on booking and status | Owners, managers and staff |
| `POST /tenants/{tenant_id}/payments/{id}/refund` | Refund everything                                    | Owners and managers        |
| `POST /tenants/{tenant_id}/payments/{id}/check`  | Ask Mollie for the status, and return only that      | Guests, with a rate limit  |
| `/tenants/{tenant_id}/mollie`                    | See, connect, choose a profile and disconnect        | Owners                     |
| `POST /mollie/webhook/{payment_id}`              | Mollie                                               | Everyone                   |

Only the list is generated. The others are not about reading or saving a row, so they are handwritten like `/me`, with the generated access checks. They live in `api/payments.py`, and `api/mollie.py` is the only file that talks to Mollie.

## What happens when someone books

1. `schedule` runs as now. If the tenant wants online payment and the price is above zero, it also sets `held_until` to 75 minutes from now and adds a `Payment` with status `new`.
2. The booking and payment are saved, and the lock on the location is released.
3. The API creates the payment at Mollie. Our payment's ID is the `Idempotency-Key`, so a repeated request cannot make a second one.
4. The response contains `checkout_url`, and the frontend sends the guest there.
5. The guest pays, and Mollie sends them back to our page and calls the webhook. Both make the API ask Mollie for the status.
6. Depending on the answer:

| Mollie says                     | Then                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `paid`                          | `held_until` becomes empty: the booking is confirmed                         |
| `open`, `pending`               | Nothing. The page says that we are waiting                                   |
| `failed`, `canceled`, `expired` | The booking is cancelled and the time is free at once. Guests can book again |

Calling Mollie happens after saving on purpose: otherwise a slow answer would block every other booking at the location.

**When something goes wrong:**

- **Mollie is down, or the connection is broken.** The booking is cancelled and the guest gets a 503. We do not quietly switch to paying at the location, because the tenant chose otherwise.
- **The webhook does not arrive.** Mollie tries 10 times in 26 hours. Meanwhile the returning guest usually makes us ask. If neither happens, the hold ends by itself after 75 minutes, so nothing needs to run in the background. That is longer than the slowest method, Bancontact, which gives guests an hour.
- **Someone pays after the hold ended.** The API locks the location and checks whether the resource is still free. If so, it confirms the booking. If not, it refunds the payment.
- **The same webhook arrives twice.** Every step first locks the payment and compares its status, so the second one changes nothing.

Cancelling a paid booking does **not** refund it by itself: whether guests get their money back depends on the tenant's conditions. The admin panel offers it as a separate choice.

## Webhooks

Mollie must reach the webhook from the internet, but the [frontend ADR](../../frontend/0001-frontend/README.md) keeps the API private. So the webhook's public address is in the frontend, which only passes it on.

A webhook contains nothing but an ID and has no signature. That is safe, because we believe nothing in it: someone who sends a fake one only makes us ask Mollie again. The answer is always `200`, also for an unknown payment, so that strangers learn nothing. Only when we cannot reach Mollie or the database is it an error, so that Mollie tries again.

| Alternative              | Why not                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Mollie's newer webhooks  | They are signed, but Mollie still recommends the classic ones for payments. An account can only have three subscriptions |
| Only asking now and then | Needs a process in the background, and guests wait longer                                                                |

## What `fastendpoints` needs first

One new option on `create`:

```yaml
create:
  access: [guest]
  rate_limit: { requests: 10, seconds: 3600 }
  fields: [activity, starts_at, people, name, email, phone]
  before_save: api.bookings:schedule
  after_save: api.payments:start # new
```

`before_save` runs inside the transaction, while the location is locked. `after_save` runs after the transaction is saved, gets the same arguments, and may change the row or raise an `HTTPException`. The response is made after it.

| Alternative                           | Why not                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Call Mollie in `before_save`          | Blocks the location meanwhile. And if saving fails afterwards, a payment exists without a booking |
| A second request to start the payment | Guests would need access to a booking after making it, and may stop in between                    |

## Talking to Mollie

Plain HTTP requests with `httpx`: we need about ten, and the API is asynchronous. Mollie's older Python package is not, and gets no new features. The newer one, `mollie-api-py`, is asynchronous but generated and large. Reconsider it if we need much more of Mollie.

What we send contains the activity, the start time and our payment's ID, but no name, email or phone number of the guest.

| Setting                                       | What                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `MOLLIE_CLIENT_ID` and `MOLLIE_CLIENT_SECRET` | Our app at Mollie                                                        |
| `MOLLIE_TOKEN_KEYS`                           | Encrypts the tokens. The first key is used, the others can still be read |
| `MOLLIE_TESTMODE`                             | `true` everywhere but in production: payments are then not real          |
| `PUBLIC_URL`                                  | The website's address, for the webhook and for returning guests          |

Without these, everything works as now and the button to connect is not shown. Mollie refuses `localhost` as a webhook, so locally we leave it out and only the returning guest makes us ask.

## Steps

Each is its own PR, and nothing changes for guests before step 4.

1. `after_save` in `fastendpoints`.
2. Connecting and disconnecting, in the API and the admin panel.
3. Cancelled bookings stay in the database, and `held_until`.
4. Paying: the payment, webhook, page to return to, and the tenant's choice to turn it on.
5. Refunds.

## Migration

Two new tables and two new columns. Existing tenants keep `at_location`, and existing bookings are confirmed.

## Not included

- Deposits, paying per person, letting guests choose between online and at the location, and trying again for the same booking.
- Partial refunds, invoices, VAT and payouts. Mollie's dashboard has them.
- Chargebacks. They are rare with these methods, and the tenant sees them at Mollie.
- Emails. So a guest who closes the page only learns from Mollie that the payment succeeded.
- Payments for our own subscription, if we ever charge tenants.

## To check while building

Mollie's documentation does not say these clearly, so try them in test mode:

- whether the refresh token changes when it is used
- whether asking for a method that the tenant has not turned on gives an error or only hides it
- whether two tenants can connect the same Mollie account without ending each other's access

Also ask Mollie what it requires of a platform before going live.

## Testing

- `fastendpoints`: `after_save` once, with `tests/sample.yaml`: that it runs after saving, and what happens when it refuses.
- `services/api`: the table with Mollie's answers, paying too late with and without a free resource, two webhooks at once, renewing a token from two requests, and an expired hold.
- **Two tenants with their own connection:** each payment uses its own token, and a webhook with the other tenant's Mollie ID changes nothing.
- Tavern: a small fake Mollie in the test environment. The owner connects, a guest books and pays, and the manager refunds.

## Sources

- Mollie: [connecting merchants](https://docs.mollie.com/docs/connect-onboard-merchants), [OAuth](https://docs.mollie.com/docs/authentication-via-oauth), [permissions](https://docs.mollie.com/docs/permissions), [creating a payment](https://docs.mollie.com/reference/create-payment), [payment statuses](https://docs.mollie.com/docs/handling-payment-status), [webhooks](https://docs.mollie.com/reference/webhooks), [newer webhooks](https://docs.mollie.com/reference/webhooks-new), [idempotency](https://docs.mollie.com/reference/api-idempotency) and [application fees](https://docs.mollie.com/docs/application-fees)
- [`mollie-api-py`](https://github.com/mollie/mollie-api-py), Mollie's newer Python package
