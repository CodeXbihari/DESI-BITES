# Razorpay integration report — staging only

Updated 7 December 2026 (IST).

## Status

**Local implementation reviewed; hosted staging integration NOT READY.** The staging project `wfjsjsmbesykvvbcsqft` has no active `desii-razorpay` function. Required secret names are absent: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `DESII_WEB_ORIGIN`. Secret values were not printed or changed.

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

Once (and only once) the function is deployed to staging, the expected endpoint path is:

`https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-razorpay/webhook`

This is a **proposed URL, not a deployed or verified endpoint**. The source accepts `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`. Configure only these events after reviewing the function; test duplicate and out-of-order events. Razorpay documents raw-body HMAC verification and event IDs for deduplication; the current handler follows that pattern. [Razorpay webhook validation](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/validate-test/) · [Order paid payload](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/orders/)

## Exact external action required

Add test-only credentials to **Supabase staging → Edge Functions → Secrets**, without sharing them in chat or putting them in Expo env files:

- `RAZORPAY_KEY_ID` — must begin `rzp_test_`.
- `RAZORPAY_KEY_SECRET`.
- `RAZORPAY_WEBHOOK_SECRET` — must match the staging webhook configuration.
- `DESII_WEB_ORIGIN` — exact authorized web origin; native callers may not send `Origin`.

Then provide deployment approval for this named staging function only. Do not configure live keys and do not deploy production.
