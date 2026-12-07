# Razorpay integration report — staging only

Updated 7 December 2026 (IST).

## Status

**Staging function and test secrets are configured; checkout and payment remain unverified.** The `desii-razorpay` function is now active on staging. Required Razorpay server secrets are present by name; values were not printed. `DESII_WEB_ORIGIN` remains unset because no deployed staging web hostname was supplied.

## Local implementation review

`supabase/functions/desii-razorpay/index.ts`:

- Requires a key ID prefixed `rzp_test_` and server-side API/webhook secrets; otherwise fails closed.
- Resolves caller identity by sending the caller's bearer session to the `desii_session_uid` PostgREST RPC, then binds payment actions to the returned user ID. The deployed staging identity mapping was not re-exercised by this report.
- Creates an intent from the stored, unexpired, user-owned quote and uses its server-calculated paise amount and INR currency; it does not accept a client price.
- Verifies checkout HMAC using the stored provider order ID/payment ID and then fetches provider payment state. A client success callback alone does not mark payment paid.
- Verifies webhook HMAC against the exact raw request body, validates event ID, checks provider amount/currency/order, and deduplicates event IDs.
- Tracks duplicate captures and protects refund/ledger/reconciliation actions with active owner membership. Refunds reserve amount and use stable idempotency before reconciliation.

Relevant Functions unit tests cover gateway signature, payment status, webhook signature tampering, order reconciliation, refund idempotency, partial refund bounds and owner authorization. These tests passed within the 116-test Functions suite. The Edge Function itself could not be compiled with Deno locally because Deno is not installed. No real Razorpay sandbox transaction, hosted webhook, refund or reconciliation was run.

## Intended staging webhook contract

The deployed staging endpoint is:

`https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-razorpay/webhook`

This URL is deployed and its request path was probed. A deliberately invalid signature returned HTTP 401, and a signed, unrecognized no-op probe returned HTTP 200. These probes verify the signature gate and handler response only; they do **not** prove that a Razorpay payment, webhook event, or database update works. The source accepts `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`. Configure only these events after reviewing the function; test duplicate and out-of-order events. [Razorpay webhook validation](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/validate-test/) · [Order paid payload](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/orders/)

## Exact external action required

The Razorpay test key ID and test API secret supplied by the user are configured in **staging Supabase Edge Function Secrets**. A distinct random webhook secret was generated and stored server-side. Do not put any of these values in Expo configuration or commit them. The local copy of the generated webhook secret is in an owner-only file outside the repository; use that exact value in Razorpay's staging/test webhook configuration.

Remaining configuration:

- Configure the Razorpay Test Mode webhook at the endpoint above. Set its signing secret to the generated staging webhook secret; choose only the five supported events listed above.
- `DESII_WEB_ORIGIN` — exact authorized web origin; native callers may not send `Origin`.

Then run a sandbox checkout and webhook delivery using an authenticated staging customer and test instrument. Do not configure live keys or deploy production.

## Staging setup evidence — 7 December 2026

- Staging secrets `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are present (names checked only).
- `desii-razorpay` deployed to staging as v1, ACTIVE, with `verify_jwt=false`; the handler performs its own session verification for app actions and HMAC verification for the webhook route.
- Invalid-signature probe: HTTP 401 `Invalid Razorpay webhook signature.`
- Signed, unrecognized no-op probe: HTTP 200 `received=true`; no order/payment data was written.
- No Razorpay API call, checkout, payment, refund, real webhook event, or customer order was run. Payment workflow is **not verified**.
- Webhook secret must still be copied to the Razorpay Test Mode webhook settings. A staging website hostname is not yet available, so browser checkout origin is not configured; native calls without an `Origin` header can be tested after an authenticated staging session is available.

## Code review update — 7 December 2026

The local source's recovery path previously called `GET /v1/orders?receipt=...`. Razorpay documents Fetch All Orders pagination/time filters and documents `receipt` as a unique value supplied when creating an order, not as a list filter. The local source now finds receipts through `from`, `to`, `count`, and `skip`, limits lookup to 20 pages, and fails closed rather than creating another provider order if it cannot establish whether one already exists. Regression tests cover pagination, no match, duplicate match, an unavailable listing, and the page bound. This fix is **local and not deployed**: the staging active function is still v1 from before this fix, and this task requires explicit staging deployment approval. [Razorpay order listing and creation reference](https://hdfcbank-collectnow-docs.razorpay.com/api/orders/create/) · [Razorpay pagination conventions](https://hdfcbank-collectnow-docs.razorpay.com/api/understand/)

Local Deno is unavailable, so no local `deno check` was possible. The new helper is plain ECMAScript and uses APIs available in Deno, but that is source inspection, not runtime proof. Re-run the staged function deployment/build and test the lost-response recovery after explicit deployment approval.
