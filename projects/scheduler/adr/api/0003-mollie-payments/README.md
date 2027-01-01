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

| Topic           | Decision                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Connecting      | Mollie Connect (OAuth): the owner signs in at Mollie and approves our app                                                          |
| Accounts        | One Mollie account and one Mollie profile per tenant, for all its locations                                                        |
| Who connects    | Owners only                                                                                                                        |
| When guests pay | Always online, while booking. Paying at the location goes away                                                                     |
| How much        | The whole price. A booking that is free is confirmed without paying. An activity without a price cannot be booked until it has one |
| Payment page    | Mollie's own page, so we never see card details                                                                                    |
| Methods         | iDEAL, Bancontact and cards: methods where the result is known within about an hour                                                |
| Holding a time  | As soon as the guest has chosen it, for 15 minutes. Once they start paying, for 75 minutes                                         |
| Is it booked?   | `Booking.status` says so: `held`, `confirmed`, `cancelled` or `expired`                                                            |
| Is it paid?     | Only Mollie's API decides. After a webhook, or when the guest returns, our API requests the payment's status from Mollie           |
| Refunds         | Not in our app yet. Tenants refund in Mollie's own dashboard                                                                       |
| Endpoints       | All come from `api.yaml`. We only write the functions behind them                                                                  |
| Other providers | The models have general names, so another provider can be added. Only Mollie is built now                                          |
| Our fee         | None. Mollie can add one per payment later (`applicationFee`)                                                                      |

## Connecting an account

We register one app at Mollie, with one client ID and secret for the whole platform. Tenants never copy a key.

1. The owner clicks **Connect Mollie** on the payments page of the admin panel.
2. The frontend makes a random secret, keeps it in a short-lived, `HttpOnly` cookie, and sends the owner to Mollie. The `state` in that link contains the secret, the tenant and the language.
3. The owner signs in at Mollie, or creates an account there, and approves.
4. Mollie sends them back to one fixed address, `/admin/mollie`. The frontend compares the secret in `state` with the cookie and passes the code to the API at once, because it expires after 30 seconds.
5. The API checks that this user is an owner of this tenant, exchanges the code for tokens, and stores them encrypted.
6. The API asks which profiles the account has. With more than one, the owner chooses.

Comparing `state` prevents that someone tricks an owner into connecting another person's Mollie account, which would then receive the money.

We ask for these permissions, and no others: `organizations.read`, `profiles.read`, `onboarding.read`, `payments.read`, `payments.write`, `refunds.read` and `refunds.write`. We do not use the last two yet. But asking for more later means that every tenant has to connect again, so we ask for them from the start.

A new Mollie account cannot receive money until Mollie has checked the company. The admin panel shows this. Guests can only book activities that cost money once Mollie reports `canReceivePayments`; until then the booking page leaves those activities out. The owner can make us ask Mollie again with a button.

**Disconnecting** stops new paid bookings, deletes the tokens, and revokes them at Mollie unless another tenant uses the same Mollie account. Old payments stay in our database. If an owner revokes our app at Mollie instead, we notice when a token no longer works, and mark the connection as `broken`. The owner then disconnects and connects again.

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
- **Every address contains the tenant.** That includes the one for payments: `/tenants/{tenant_id}/payments/{payment_id}/check`. The payment must belong to that tenant. We then ask Mollie with that tenant's token, for the payment ID that we stored ourselves.
- **One address does not contain it:** where Mollie sends the owner after connecting. We register that address once for the whole app, and Mollie's documentation says that ours "must match the URL you set when registering your app". It does not say whether a different path on the same domain also matches. One fixed address works either way. There, the tenant comes from the `state` of step 2, which only counts with the secret from the cookie, and the API checks again that the user owns it.
- **Tokens stay in the API.** They are `secret` fields, so no response contains them, not even for platform admins. They are not logged either.
- **Tokens are encrypted.** Each tenant has its own Mollie tokens, in its one `PaymentConnection`. `fastendpoints` encrypts every `secret` field before saving it, with one key of our own, `SECRET_FIELDS_KEY`, which is the same for all tenants and comes from the environment. So a copy of the database alone gives no access to any Mollie account. If that key ever leaks, we encrypt the tokens again with a new one in a small script.

An access token lasts an hour, and the refresh token does not expire. The API renews the access token a few minutes early, with the connection's row locked in Postgres, so that two requests do not do it at the same time, also not on different servers. Mollie does not document whether the refresh token changes, so we always store the one we get back.

## Models

Both belong to a tenant. Like every model, they get a random `id` as primary key. The exact fields and access rules of everything below are in [`api.yaml`](../../../services/api/api.yaml).

| Model               | Fields                                                                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PaymentConnection` | provider: `mollie`, account_id, account_name, profile_id, broken, hidden: code, access_token_expires_at, and secret: refresh_token, access_token. One per tenant |
| `Payment`           | booking, provider: `mollie`, provider_payment_id, amount_cents, payment_status, checkout_url, lost_booking. One per booking                                      |

`payment_status` uses Mollie's words: `open`, `pending`, `paid`, `failed`, `canceled` or `expired`. It is not called `status`, because `fastendpoints` makes one database type per field name, and a booking's `status` has other values.

**Why two statuses.** The booking's `status` says whether the time is taken; `payment_status` says what happened to the money. They do not always agree:

| Booking     | Payment | When                                                    |
| ----------- | ------- | ------------------------------------------------------- |
| `confirmed` | None    | The booking is free                                     |
| `cancelled` | `paid`  | Staff cancelled a paid booking                          |
| `expired`   | `paid`  | The guest paid after the time was given to someone else |

With one status, the last two would not show that a guest may still get money back. Those payments also get `lost_booking`, so that the admin panel can point them out without looking up every booking.

**Why `Payment` is not part of `Booking`.** A booking says who comes when; a payment says what happened to the money. Apart, a booking does not get fields that only matter to the provider, and a deposit or second attempt can be added later. You still find it through the booking, as `booking.payments`.

Existing models change too:

- `Tenant` gets `can_receive_payments`, which only our own code sets.
- `Booking` gets a `status`, so that nobody has to work it out from other fields:

  | Status      | Meaning                                   | Keeps the time taken |
  | ----------- | ----------------------------------------- | -------------------- |
  | `held`      | The guest is filling in details or paying | Until `held_until`   |
  | `confirmed` | Paid, or free                             | Yes                  |
  | `cancelled` | By staff, or the payment failed           | No                   |
  | `expired`   | The guest did not finish in time          | No                   |

- `Booking` also gets `held_until`, which only says how long `held` lasts, and a relation `payments`. Its name and email become optional, because a held booking does not have them yet. The API refuses to confirm one without them.
- Cancelling sets the status to `cancelled` and marks the row as deleted (`soft`). Today it really removes the row, and then a payment would lose its booking. From now on `schedule` only counts bookings that are `confirmed`, or `held` with time left. It sets those without time left to `expired` when it comes across them, so this needs no task in the background.

All paths start with `/tenants/{tenant_id}`:

| Path                                                    | For                                                      | Who                                              |
| ------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------ |
| `POST /locations/{location_id}/bookings`                | Hold a time                                              | Guests, with a rate limit                        |
| `PATCH /locations/{location_id}/bookings/{booking_id}`  | Fill in the details, or choose another time              | Guests, with a rate limit, until it is confirmed |
| `DELETE /locations/{location_id}/bookings/{booking_id}` | Cancel                                                   | Owners, managers and staff                       |
| `POST /payments`                                        | Start paying for a booking                               | Guests, with a rate limit                        |
| `POST /payments/{payment_id}/check`                     | Request the status from Mollie, and return what happened | Guests and the webhook, with a rate limit        |
| `GET /payments`                                         | List of payments, with filters on booking and status     | Owners, managers and staff                       |
| `POST /payment_connections`                             | Connect, with the code from Mollie                       | Owners                                           |
| `GET /payment_connections`                              | See the connection                                       | Owners                                           |
| `GET /payment_connections/{id}/profiles`                | The profiles to choose from                              | Owners                                           |
| `PATCH /payment_connections/{id}`                       | Choose a profile                                         | Owners                                           |
| `POST /payment_connections/{id}/refresh`                | Ask Mollie again whether the tenant can receive payments | Owners                                           |
| `DELETE /payment_connections/{id}`                      | Disconnect                                               | Owners                                           |

All of them are generated. Most change a row, so they are a normal `POST`, `PATCH` or `DELETE`. Only `check` and `refresh` are an `action`, because the change comes from Mollie and not from the request. The functions behind them are in `api/bookings.py` and `api/payments.py`, and `api/mollie.py` is the only file that talks to Mollie.

## What happens when someone books

The guest holds the time first and pays last. So they hear that a time is taken right after choosing it, and not after typing everything or paying.

1. **Choose.** The guest picks the activity, the number of people and the time, and goes on to the details. The frontend's server then creates the booking. `schedule` checks everything, picks a resource, and saves it as `held` for 15 minutes. If the time was just taken, the guest hears it here.
2. **Fill in.** The page shows until when the time is held. A guest who goes back and chooses something else changes the same booking (`PATCH`), so they are never in their own way. The browser keeps its ID in an `HttpOnly` cookie, so this also works after a reload or after coming back from Mollie. At another location it is a new booking, and the old one expires.
3. **Complete.** The guest sends their name, email and phone number, with a `PATCH` too. If the booking is free, it is `confirmed` now. Otherwise the API holds it for 75 minutes from now, and the frontend's server sends a second request, `POST /payments`. That creates the payment at Mollie and returns `checkout_url`. The guest notices only one step.
4. **Pay** on Mollie's page.
5. **Confirm.** Mollie sends the guest back to our page, and calls our webhook. Both lead to `check`: our API requests the payment from Mollie (`GET /v2/payments/{id}`) and reads its status:

| Status at Mollie                | Then                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `paid`                          | The booking is `confirmed`                                                     |
| `open`, `pending`               | Nothing. The page says that we are waiting                                     |
| `failed`, `canceled`, `expired` | The booking is `cancelled` and the time is free at once. Guests can book again |

**Starting a payment twice** is not possible: a booking has at most one payment. The `Idempotency-Key` at Mollie and the payment's own ID both follow from the booking. So if Mollie's answer gets lost, a second attempt gives the same payment, and its addresses still work. Once the payment is saved, another attempt gets a 409. The frontend then reads `checkout_url` from the booking, which a `PATCH` returns with its payment. Once there is a payment, the activity, time and number of people can no longer change, because the price is fixed.

**When something goes wrong:**

- **The 15 minutes are over before the guest is done.** The `PATCH` holds the same time again if it is still free, and the guest notices nothing. If not, they choose another time, and keep what they typed.
- **The guest closes the page.** The time is free again after 15 minutes, or after 75 if they were paying.
- **Mollie is down, or the connection is broken.** The guest gets a 503 and can try again while the time is held.
- **The webhook does not arrive.** Mollie tries 10 times in 26 hours. Usually the guest has returned by then, and the API has already requested the status. If neither happens, the hold ends by itself. 75 minutes is longer than the slowest method, Bancontact, which gives guests an hour.
- **Someone pays after the hold ended.** The API checks whether the resource is still free. If so, it confirms the booking. If not, the booking stays `expired` with a payment that is `paid`. The admin panel shows these as "Paid, not booked", and the tenant refunds the guest in Mollie's dashboard.
- **The same webhook arrives twice.** An action locks the payment's row until it is done, so the second one changes nothing.
- **Someone holds many times without booking.** Holding is free and needs no name, so this gets easier than today. The rate limit per visitor and the 15 minutes keep it small, but do not rule it out. Going back to change the time also counts, so the limit goes from 10 to 30 per hour.

**Cancelling a paid booking** does not refund it. The admin panel shows that payment as "Paid, not booked" too, and the tenant refunds it in Mollie's dashboard.

### Two guests at the same time

This exists already, and payments use it too. Two guests may want the last free arena at the same moment. Both requests would see that it is free, and both would take it.

So while `schedule` picks a resource, it locks the location's row in Postgres (`SELECT ... FOR UPDATE`). A second booking at that location waits a few milliseconds, and then sees that the arena is taken. Other locations do not wait. It is the location and not the resource, because `schedule` chooses between all resources there.

The lock is in the database and not in Python, so it also works with several FastAPI workers or servers.

It lasts until the booking is saved. Paying is a separate request, which does not take this lock. Otherwise every other guest at that location would wait for Mollie too.

A `PATCH` locks the booking first and then the location. `schedule` has the location when it marks holds as `expired`, so it skips bookings that are locked at that moment. Otherwise the two could wait for each other.

### Why not a background task?

- **To create the payment:** the guest waits for `checkout_url`, so the API needs Mollie's answer before it can respond.
- **To end holds or check payments:** FastAPI's background tasks live in the memory of one worker and are lost when it restarts. `held_until` in the database needs no task at all.

## Webhooks

A webhook is a request from Mollie to us, to tell that a payment changed. Mollie is on the internet, but our API is not: the [frontend ADR](../../frontend/0001-frontend/README.md) decided that only the Next.js server can reach it. So Mollie calls an address of the website, and a small route there passes the request on to the API:

```text
Mollie -> https://<website>/api/tenants/<tenant>/payments/<payment>/webhook
       -> API: POST /tenants/<tenant>/payments/<payment>/check
```

So the webhook is only another name for `check`, the same endpoint as for a returning guest. That name is on the website and not in `fastendpoints`, because the API itself cannot be reached from the internet.

Mollie's request contains only its payment ID. It does not say whether the payment succeeded, and it has no signature, so anyone could send one. That is safe, because we do not use anything from it: the address says which payment it is, and the API requests the status from Mollie itself. A fake webhook only causes one extra request.

An unknown payment gives a 404. That tells strangers nothing, because the IDs are random. If Mollie or the database cannot be reached it is an error too, so that Mollie tries again.

| Alternative             | Why not                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Mollie's newer webhooks | They are signed, but Mollie still recommends the classic ones for payments. An account can only have three subscriptions |
| Making the API public   | Opens all of it to the internet for one address                                                                          |

## Changes in `api.yaml`

Every endpoint is generated, so access, tenants, validation and the API client work the same everywhere. For that, `fastendpoints` gets five general options, which came with this decision. It knows nothing about Mollie, because other projects use it as well.

| Option                      | What                                                  | For                                      |
| --------------------------- | ----------------------------------------------------- | ---------------------------------------- |
| `secret: true`              | Encrypts a field in the database and never returns it | The tokens                               |
| `before_save` on `update`   | Calls our function; before, only on `create` could    | Completing a booking, choosing a profile |
| `before_delete` on `delete` | Calls our function first                              | Cancelling, disconnecting                |
| `actions`                   | A `POST` below one row that calls our function        | `check` and `refresh`                    |
| Named values in `returns`   | A query or action can return several values           | The profiles, the result of `check`      |

A guest proves nothing but knowing the booking's ID, which is random and only given to whoever made it. With it they can change a booking that is still `held`, and pay for it. The answer contains what they typed themselves. Once the booking is confirmed or cancelled, a `PATCH` is refused, so the ID then gives no access to a name, email or phone number.

`POST /payments` and `check` wait at most 10 seconds for Mollie.

| Alternative                                           | Why not                                                                                                     |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Hold the time only when the guest sends their details | The guest can lose the time after typing everything                                                         |
| Call Mollie while saving the booking                  | Other guests at that location wait for Mollie                                                               |
| Work out the status from `held_until` and `deleted`   | Nobody can see at once what a booking is, and every query has to repeat the rule                            |
| `POST /finish`, `/release` and `/cancel`              | Verbs for what `PATCH` and `DELETE` already say                                                             |
| `PUT` instead of `PATCH`                              | `PUT` replaces the whole row, so a guest would have to send everything again. All our updates are a `PATCH` |

## Talking to Mollie

With [`mollie-api-py`](https://github.com/mollie/mollie-api-py), Mollie's new Python package. It is asynchronous like our API, and covers everything we need: connecting, renewing tokens, profiles, payments and refunds. Its version is fixed in `uv.lock`, because new ones appear often.

It can use one token for everything, also from the environment. We do not use that: each call makes a client with the token of one tenant.

What we send contains the activity, the start time and our booking's ID, but no name, email or phone number of the guest.

| Setting                                       | What                                                            |
| --------------------------------------------- | --------------------------------------------------------------- |
| `SECRET_FIELDS_KEY`                           | Our own key that encrypts the tokens of all tenants             |
| `PAYMENT_TESTMODE`                            | `true` everywhere but in production: payments are then not real |
| `PUBLIC_URL`                                  | The website's address, for the webhook and for returning guests |
| `MOLLIE_CLIENT_ID` and `MOLLIE_CLIENT_SECRET` | Our app at Mollie. Another provider would bring its own         |
| `MOLLIE_API_URL` and `MOLLIE_AUTHORIZE_URL`   | Optional. Only to use the fake Mollie below                     |

All but the last are required: the API does not start without them, so a mistake shows at once and not when a guest pays. The website needs `MOLLIE_CLIENT_ID` too, and uses its own `AUTH_URL` as its address.

**On your own computer**, `make up` starts a small fake Mollie with a page to choose "paid" or "failed". It calls the webhook too, so everything works without an account or internet. The Tavern tests use the same one. To try the real Mollie in test mode, make your computer reachable with a tunnel such as ngrok, because Mollie refuses `localhost`.

## Migration

Two new tables and three new columns, and a booking's name and email become optional. So does its link between activity and resource, so that a hold that nobody finished does not keep that link forever. Existing bookings get the status `confirmed`.

As soon as this is live, a tenant without a connected account gets no more bookings that cost money. An activity without a price cannot be booked at all. So ask tenants to connect and to set their prices on the same day.

## Not included

- Paying at the location, deposits, paying per person, and trying again for the same booking after a payment failed.
- A second provider.
- Refunds from our admin panel, invoices, VAT and payouts. Mollie's dashboard has them. We do not hear about refunds made there.
- Chargebacks. They are rare with these methods, and the tenant sees them at Mollie.
- Emails. So a guest who closes the page only learns from Mollie that the payment succeeded.
- Payments for our own subscription, if we ever charge tenants.

## To check before going live

Mollie's documentation does not say these clearly, and the fake Mollie cannot tell. Try them in test mode, once we have registered our app:

- whether the address after connecting must match completely, or only its domain
- whether the refresh token changes when it is used
- whether asking for a method that the tenant has not turned on gives an error or only hides it
- whether two tenants can connect the same Mollie account without ending each other's access

Also ask Mollie what it requires of a platform before going live.

## Testing

| Test                                                    | Against                       | When                                                              |
| ------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| Python tests in `services/api`                          | Postgres and the fake Mollie  | Every pull request                                                |
| Tavern: the whole story                                 | The fake Mollie               | Every pull request                                                |
| The same story, and a browser that pays (not built yet) | The real Mollie, in test mode | Every night, before a release, and when we update `mollie-api-py` |

- **Python:** the table with statuses, paying too late with and without a free resource, two checks at once, renewing a token from two requests, an expired hold, choosing another time, and completing a booking just when the hold ends.
- **Two tenants with their own connection:** each payment uses its own token, and the address of one tenant with the payment of another gives a 404.
- **The story:** the owner connects, and a guest books and pays. Another guest's payment fails, and the time is free again.

The fake Mollie only does what we think Mollie does. So the last test uses the real one, with a test account of our own. We can build it once we have registered our app at Mollie. In test mode, Mollie's payment page lets you choose whether the payment succeeds, so a browser can click through it without real money.

It does not run on every pull request: it needs secrets, and then a problem at Mollie would stop all our work. The webhook needs a public address, so this test runs against a test version of the website on the internet, which we do not have yet. Until then, it runs without the webhook: the returning guest makes the API request the status. Approving the connection by signing in at Mollie stays a manual step, done once for the test account.

## Sources

- Mollie: [connecting merchants](https://docs.mollie.com/docs/connect-onboard-merchants), [OAuth](https://docs.mollie.com/docs/authentication-via-oauth), [the address after connecting](https://docs.mollie.com/reference/oauth-authorize), [permissions](https://docs.mollie.com/docs/permissions), [creating a payment](https://docs.mollie.com/reference/create-payment), [payment statuses](https://docs.mollie.com/docs/handling-payment-status), [webhooks](https://docs.mollie.com/reference/webhooks), [newer webhooks](https://docs.mollie.com/reference/webhooks-new), [idempotency](https://docs.mollie.com/reference/api-idempotency) and [application fees](https://docs.mollie.com/docs/application-fees)
- [`mollie-api-py`](https://github.com/mollie/mollie-api-py), Mollie's newer Python package
