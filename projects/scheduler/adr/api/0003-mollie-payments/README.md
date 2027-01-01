# ADR 0003: Online payments with Mollie

|            |                                        |
| ---------- | -------------------------------------- |
| **Status** | Proposed                               |
| **Date**   | 2027-01-01                             |
| **Scope**  | `services/api` and `services/frontend` |

## Summary

Every tenant connects its own Mollie account with a button. Guests pay online while booking, and the money goes straight to that tenant's account. We never hold money, and no tenant can reach the payments of another.

This builds on the [booking system](../0001-booking-system/README.md). Number 0002 is taken by the proposal for upsells.

## Decisions

| Topic            | Decision                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Connecting       | Mollie Connect (OAuth): the owner signs in at Mollie and approves our app                                                          |
| Accounts         | One Mollie account and one Mollie profile per tenant, for all its locations                                                        |
| Who connects     | Owners only                                                                                                                        |
| When guests pay  | Always online, while booking. Paying at the location goes away                                                                     |
| How much         | The whole price. A booking that is free is confirmed without paying. An activity without a price cannot be booked until it has one |
| Payment page     | Mollie's own page, so we never see card details                                                                                    |
| Methods          | iDEAL, Bancontact and cards: methods where the result is known within about an hour                                                |
| Until it is paid | The booking holds its resource for at most 75 minutes                                                                              |
| Is it paid?      | Only Mollie's API decides. After a webhook, or when the guest returns, our API requests the payment's status from Mollie           |
| Refunds          | The full amount, by an owner or manager. The tenant chooses whether cancelling a booking also refunds it                           |
| Other providers  | The models and settings have general names, so another provider can be added. Only Mollie is built now                             |
| Our fee          | None. Mollie can add one per payment later (`applicationFee`)                                                                      |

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

A new Mollie account cannot receive money until Mollie has checked the company. The admin panel shows this. Guests can only book activities that cost money once Mollie reports `canReceivePayments`; until then the booking page says that booking is not possible yet.

**Disconnecting** stops new paid bookings, deletes the tokens, and revokes them at Mollie unless another tenant uses the same Mollie account. Old payments stay in our database, but refunds then have to be done in Mollie's own dashboard. If an owner revokes our app at Mollie instead, we notice when a token no longer works, and mark the connection as broken.

| Alternative                                | Why not                                                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Tenants paste their own API key            | Quicker to build. But people copy secrets around, a key has no limited permissions, and we cannot see whether the account is ready |
| One Mollie account for the whole platform  | We would receive other companies' money, and have to pay it out, refund it and answer for it                                       |
| A Mollie account per location              | Needs more setup for every tenant. Add it when a tenant has locations in separate companies                                        |
| Building a layer for several providers now | We do not know yet what a second one needs. General names cost nothing now and prevent renaming later; the rest can wait           |

## Keeping tenants apart

This is the most important part: a mistake sends money to the wrong company.

- **The tenant picks the token, never the request.** Code that calls Mollie takes a tenant and loads its connection. No function takes a token or a Mollie account from outside.
- **The database enforces it.** `PaymentConnection` and `Payment` belong to a tenant, and the foreign key from a payment to its booking includes the tenant, as everywhere else. So a payment can never belong to another tenant's booking.
- **Every address contains the tenant.** That includes the webhook: `/tenants/{tenant_id}/payments/{payment_id}/webhook`. The payment must belong to that tenant, and the ID that Mollie sends must be the one stored on it. We then ask Mollie with that tenant's token.
- **One address cannot contain it:** where Mollie sends the owner after connecting. Mollie only accepts the exact address that we registered for the whole app. There, the tenant comes from the cookie of step 2, and the API checks again that the user owns it.
- **Tokens stay in the API.** They are `hidden` fields, so no response contains them, not even for platform admins. They are not logged either.
- **Tokens are encrypted** with a key from the environment (`PAYMENT_TOKEN_KEYS`), not stored in the database. So a copy of the database alone gives no access to any Mollie account. Several keys can be active at once, to replace one without downtime (`MultiFernet` from `cryptography`, which is already installed).

An access token lasts an hour, and the refresh token does not expire. The API renews the access token a few minutes early, with the connection's row locked in Postgres, so that two requests do not do it at the same time, also not on different servers. Mollie does not document whether the refresh token changes, so we always store the one we get back.

## Models

Both belong to a tenant.

| Model               | Fields                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PaymentConnection` | provider: `mollie`, account_id, account_name, profile_id, status: `active` or `broken`, and hidden: refresh_token, access_token, access_token_expires_at. One per tenant |
| `Payment`           | booking, provider: `mollie`, provider_payment_id, amount_cents, status, checkout_url, refund_id and refund_status (optional)                                             |

`Payment.status` uses Mollie's words: `open`, `pending`, `paid`, `failed`, `canceled` or `expired`.

**Why `Payment` is not part of `Booking`.** A booking says who comes when; a payment says what happened to the money. Apart, a booking does not get seven fields that only matter to the provider, guests can start a payment without being able to change a booking, and a deposit or second attempt can be added later. You still find it through the booking, as `booking.payments`.

Existing models change too:

- `Tenant` gets `refund_on_cancel`, which is off by default, and `can_receive_payments`, which only our own code sets.
- `Booking` gets `held_until`, optional. Empty means confirmed. It gets a relation `payments`.
- Cancelling a booking only marks it as deleted, because its payment must stay for the accounts. So `schedule` must now skip deleted bookings, and bookings whose `held_until` has passed.

All paths start with `/tenants/{tenant_id}`:

| Path                                  | For                                                  | Who                        |
| ------------------------------------- | ---------------------------------------------------- | -------------------------- |
| `POST /payments`                      | Start paying for a booking                           | Guests, with a rate limit  |
| `GET /payments`                       | List of payments, with filters on booking and status | Owners, managers and staff |
| `POST /payments/{payment_id}/refund`  | Refund everything                                    | Owners and managers        |
| `POST /payments/{payment_id}/check`   | Request the status from Mollie, and return only that | Guests, with a rate limit  |
| `POST /payments/{payment_id}/webhook` | Mollie tells us that something changed               | Everyone                   |
| `/payment_connection`                 | See, connect, choose a profile and disconnect        | Owners                     |

The first two are generated. The others are not about reading or saving a row, so they are handwritten like `/me`, with the generated access checks. They live in `api/payments.py`, and `api/mollie.py` is the only file that talks to Mollie.

## What happens when someone books

1. The guest confirms. The frontend's server sends the booking to the API, as now. `schedule` picks a resource, and if the price is above zero, it sets `held_until` to 75 minutes from now.
2. The frontend's server then sends the booking's ID to `POST /payments`. The API creates the payment at Mollie, saves it, and returns `checkout_url`. The guest notices nothing of these two requests.
3. The guest pays on Mollie's page.
4. Mollie sends the guest back to our page, and calls our webhook. In both cases our API requests the payment from Mollie (`GET /v2/payments/{id}`) and reads its status.
5. Depending on the status:

| Status at Mollie                | Then                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `paid`                          | `held_until` becomes empty: the booking is confirmed                         |
| `open`, `pending`               | Nothing. The page says that we are waiting                                   |
| `failed`, `canceled`, `expired` | The booking is cancelled and the time is free at once. Guests can book again |

**Starting a payment twice** is not possible: the booking's ID is the `Idempotency-Key`, and the API refuses when the booking already has a payment.

**When something goes wrong:**

- **Mollie is down, or the connection is broken.** The guest gets a 503 and can try again while the time is held.
- **The webhook does not arrive.** Mollie tries 10 times in 26 hours. Usually the guest has returned by then, and the API has already requested the status. If neither happens, the hold ends by itself after 75 minutes: `schedule` then sees the time as free. That is longer than the slowest method, Bancontact, which gives guests an hour.
- **Someone pays after the hold ended.** The API checks whether the resource is still free. If so, it confirms the booking. If not, it refunds the payment.
- **The same webhook arrives twice.** The API locks the payment's row and compares the status, so the second one changes nothing.

**Cancelling a paid booking** refunds it if the tenant turned on `refund_on_cancel`. Otherwise the admin panel offers the refund as a separate choice. If a refund fails, the booking is still cancelled, and the panel shows that the refund has to be tried again.

### Two guests at the same time

This exists already, and payments use it too. Two guests may want the last free arena at the same moment. Both requests would see that it is free, and both would take it.

So while `schedule` picks a resource, it locks the location's row in Postgres (`SELECT ... FOR UPDATE`). A second booking at that location waits a few milliseconds, and then sees that the arena is taken. Other locations do not wait. It is the location and not the resource, because `schedule` chooses between all resources there.

The lock is in the database and not in Python, so it also works with several FastAPI workers or servers.

It lasts until the booking is saved. That is why paying is a second request: if the same request also waited for Mollie, every other guest at that location would wait too.

### Why not a background task?

- **To create the payment:** the guest waits for `checkout_url`, so the API needs Mollie's answer before it can respond.
- **To end holds or check payments:** FastAPI's background tasks live in the memory of one worker and are lost when it restarts. `held_until` in the database needs no task at all.

## Webhooks

A webhook is a request from Mollie to us, to tell that a payment changed. Mollie is on the internet, but our API is not: the [frontend ADR](../../frontend/0001-frontend/README.md) decided that only the Next.js server can reach it. So Mollie calls an address of the website, and a small route there passes the request on to the API:

```text
Mollie -> https://<website>/api/tenants/<tenant>/payments/<payment>/webhook -> API
```

The request contains only Mollie's payment ID. It does not say whether the payment succeeded, and it has no signature, so anyone could send one. That is safe, because the API never uses it as proof: it requests the status from Mollie itself. A fake webhook only causes one extra request.

The answer is always `200`, also for an unknown payment, so that strangers learn nothing. Only when Mollie or the database cannot be reached is it an error, so that Mollie tries again.

| Alternative             | Why not                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Mollie's newer webhooks | They are signed, but Mollie still recommends the classic ones for payments. An account can only have three subscriptions |
| Making the API public   | Opens all of it to the internet for one address                                                                          |

## Creating a payment in `api.yaml`

`fastendpoints` needs nothing new. A payment is a row that a guest creates, and the existing `before_save` calls Mollie:

```yaml
payments:
  model: Payment
  scope: tenant
  operations:
    create:
      access: [guest]
      rate_limit: { requests: 10, seconds: 3600 }
      fields: [booking]
      before_save: api.payments:start # fills the amount, status and checkout_url
    list:
      access: [owner, manager, staff]
      filters: [booking, status]
```

The generated code checks that the booking belongs to the tenant. `start` locks only that booking, not the location, and waits at most 10 seconds for Mollie.

A guest proves nothing but knowing the booking's ID, which is random and only given to whoever made it. All they can do with it is pay.

| Alternative                              | Why not                                                                           |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| A new option `after_save` on the booking | One request instead of two, but a new concept in `fastendpoints` for a single use |
| Call Mollie while saving the booking     | Other guests at that location wait for Mollie                                     |

## Talking to Mollie

With [`mollie-api-py`](https://github.com/mollie/mollie-api-py), Mollie's new Python package. It is asynchronous like our API, and covers everything we need: connecting, renewing tokens, profiles, payments and refunds. Its version is fixed in `uv.lock`, because new ones appear often.

It can use one token for everything, also from the environment. We do not use that: each call makes a client with the token of one tenant.

What we send contains the activity, the start time and our booking's ID, but no name, email or phone number of the guest.

| Setting                                       | What                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `PAYMENT_TOKEN_KEYS`                          | Encrypts the tokens. The first key is used, the others can still be read |
| `PAYMENT_TESTMODE`                            | `true` everywhere but in production: payments are then not real          |
| `PUBLIC_URL`                                  | The website's address, for the webhook and for returning guests          |
| `MOLLIE_CLIENT_ID` and `MOLLIE_CLIENT_SECRET` | Our app at Mollie. Another provider would bring its own                  |
| `MOLLIE_API_URL`                              | Optional. Only to use the fake Mollie below                              |

All but the last are required: the API does not start without them, so a mistake shows at once and not when a guest pays.

**On your own computer**, `make up` starts a small fake Mollie with a page to choose "paid" or "failed". It calls the webhook too, so everything works without an account or internet. The Tavern tests use the same one. To try the real Mollie in test mode, make your computer reachable with a tunnel such as ngrok, because Mollie refuses `localhost`.

## Steps

Each is its own PR. Nothing changes for guests before step 4.

1. Connecting and disconnecting, in the API and the admin panel, with the fake Mollie.
2. Every tenant connects its account.
3. Cancelled bookings stay in the database, and `held_until`.
4. Paying: the payment, the webhook and the page to return to. The text about paying at the location goes away.
5. Refunds, and `refund_on_cancel`.

## Migration

Two new tables and three new columns. Existing bookings are confirmed.

From step 4 on, a tenant without a connected account gets no more bookings that cost money. So step 2 has to be finished first.

## Not included

- Paying at the location, deposits, paying per person, and trying again for the same booking after a payment failed.
- A second provider.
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

| Test                                                        | Against                       | When                                                              |
| ----------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| Python tests in `services/api`                              | Postgres and prepared answers | Every pull request                                                |
| Tavern: the whole story                                     | The fake Mollie               | Every pull request                                                |
| `make test-mollie`: the same story, and a browser that pays | The real Mollie, in test mode | Every night, before a release, and when we update `mollie-api-py` |

- **Python:** the table with statuses, paying too late with and without a free resource, two webhooks at once, renewing a token from two requests, and an expired hold.
- **Two tenants with their own connection:** each payment uses its own token, and a webhook with the other tenant's Mollie ID changes nothing.
- **The story:** the owner connects, a guest books and pays, and the manager refunds. Another guest's payment fails, and the time is free again.

The fake Mollie only does what we think Mollie does. So the last test uses the real one, with a test account of our own. In test mode, Mollie's payment page lets you choose whether the payment succeeds, so a browser can click through it without real money.

It does not run on every pull request: it needs secrets, and then a problem at Mollie would stop all our work. The webhook needs a public address, so this test runs against a test version of the website on the internet, which we do not have yet. Until then, it runs without the webhook: the returning guest makes the API request the status. Approving the connection by signing in at Mollie stays a manual step, done once for the test account.

## Sources

- Mollie: [connecting merchants](https://docs.mollie.com/docs/connect-onboard-merchants), [OAuth](https://docs.mollie.com/docs/authentication-via-oauth), [permissions](https://docs.mollie.com/docs/permissions), [creating a payment](https://docs.mollie.com/reference/create-payment), [payment statuses](https://docs.mollie.com/docs/handling-payment-status), [webhooks](https://docs.mollie.com/reference/webhooks), [newer webhooks](https://docs.mollie.com/reference/webhooks-new), [idempotency](https://docs.mollie.com/reference/api-idempotency) and [application fees](https://docs.mollie.com/docs/application-fees)
- [`mollie-api-py`](https://github.com/mollie/mollie-api-py), Mollie's newer Python package
