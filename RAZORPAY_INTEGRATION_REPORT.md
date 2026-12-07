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

## Deployment verification — 7 December 2026

The attached request authorized the staging deployment. Only `desii-razorpay` was deployed to project `wfjsjsmbesykvvbcsqft`; no migration or other function was deployed.

| Record | Value |
| --- | --- |
| Previous version | v1 ACTIVE |
| New version | v2 ACTIVE |
| Source revision | `eed9dc1` |
| Deployment timestamp | `2026-12-07T15:08:23.300Z` (20:38:23.300 IST) |
| Function resource ID | `4dc430c7-a75b-40c0-80ca-cbe9bd8e7316` |
| Bundle SHA-256 | `f5bdec1029c6b62729be1c893975d85d942f83068bb92f6f70fc0037fe3aefb5` |
| Deployment ID | Supabase CLI returned no separate deployment ID; resource ID and bundle SHA above identify the deployed function build. |

Supabase's remote bundle service accepted `index.ts`, `orderLookup.mjs`, and `signatures.mjs`; the active v2 executed the hosted probes, providing remote Deno runtime evidence. Local `deno` remains unavailable. Repeated probes returned: unauthenticated app action 401 (`Authenticated Supabase session required.`), unapproved Origin 403, invalid webhook signature 401, and correctly signed unsupported no-op webhook 200. No provider API request was made.

The new recovery code is deployed. It uses the documented `from`/`to`/`count`/`skip` order listing filters, searches at most 20 pages, and fails closed beyond that bound. The five regression tests pass. [Razorpay order-list pagination](https://hdfcbank-collectnow-docs.razorpay.com/api/understand/) · [Order receipt reference](https://hdfcbank-collectnow-docs.razorpay.com/api/orders/create/)

## Remaining provider gates

- Secret-name check: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` present; `DESII_WEB_ORIGIN` absent. No deployed staging web origin was found in repository configuration. The remote secret value cannot be read for verification. The supplied key was test-prefixed, and the server rejects IDs without `rzp_test_`.
- The test credentials were previously disclosed in chat; rotation is **not confirmed**. No Razorpay API request or checkout was attempted pending confirmation of rotation.
- The Test Mode Razorpay dashboard webhook has not been configured with the staging URL and matching signing secret. The synthetic HMAC no-op check only confirms handler signature validation; no actual Razorpay delivery was observed.
- A genuine synthetic Customer 1 Supabase session passed identity mapping and role-isolation API checks, but no valid quote was submitted to the payment endpoint. An authenticated request with a nonexistent quote returned 404 before any Razorpay API call or write. Staging still has 0 orders, 0 payment intents, 0 webhook events, and 15 quote rows.

## Rollback

If v2 causes a regression, deploy only the pre-fix `desii-razorpay` source from repository commit `04cbf7c` to staging from a clean detached worktree. Use `supabase functions deploy desii-razorpay --use-api --remote=wfjsjsmbesykvvbcsqft`. No migration or secret rollback is required. This rollback was documented, not executed.

## Test-mode provider order verification — 7 December 2026

Using the existing staging secrets, the deployed function accepted the test-prefixed key and successfully created a provider order through the Razorpay API for an authenticated synthetic customer. The returned INR amount (24,000 paise) matched a server-authoritative staging quote. A retry for the same quote recovered the same provider order and payment intent; the provider payments lookup returned no captured payment and left the intent pending. This verifies API connectivity, test-order creation, amount/currency checks, and same-reference recovery. It is not a successful payment.

The paid-order RPC rejected the still-pending intent with `23514` (`Verified payment required`), and the synthetic customer had zero visible orders. Customer access to the owner payment ledger returned 403; invalid payment callback signature returned 401. The synthetic owner read one pending payment through the ledger. No payment, customer order, refund, provider webhook event, or webhook-driven reconciliation was performed.

The earlier user instruction explicitly waived test credential rotation as a prerequisite for this staging session; no rotation was performed. Values remain server-side and were not printed. This waiver applies only to sandbox testing. The Test Mode webhook still needs dashboard configuration using the same staging signing secret and the deployed URL.
