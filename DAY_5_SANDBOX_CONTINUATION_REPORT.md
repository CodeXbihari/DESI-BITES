# DESI-BITES — Day 5 Sandbox Continuation

Date: 7 December 2026 (IST)
Environment: Supabase staging `wfjsjsmbesykvvbcsqft` only
Function: `desii-razorpay` v2 from `eed9dc1`
Production/COD/MSG91: untouched

## Verified provider and backend behavior

- A genuine synthetic Customer 1 session signed in through Supabase Auth, mapped to the expected app identity, and created a server-authoritative delivery quote for synthetic menu data: **₹240 / 24,000 paise, INR**.
- The deployed function successfully created a Razorpay **Test Mode** provider order. A retry for the same quote returned the same intent and provider order. The Razorpay order payment lookup was reachable and showed no captured payment; intent remained pending. No credential values or provider IDs are included here.
- Order confirmation for the unpaid quote was rejected with SQLSTATE `23514` (`Verified payment required`); the customer still had **0 visible orders**.
- The synthetic owner’s server-checked payment ledger succeeded and showed the one pending intent. The customer was denied owner ledger access (HTTP 403). A forged/invalid payment signature was rejected (HTTP 401).
- Previously verified v2 route probes remain: unauthenticated request 401; unapproved Origin 403; invalid webhook HMAC 401; signed no-op HMAC 200. These do not prove Razorpay dashboard delivery.

## Device and order lifecycle status

The Stage 1 emulator initially held the synthetic owner account. The owner UI showed an access error for `shop_members`, but a direct staging membership query and server-side owner payment ledger succeeded. After selecting the customer account, Android displayed `127.0.0.1:8091/_expo/loading?platform=android — Connection is not secure`. We stopped without bypassing the warning. Customer app checkout, add-to-cart persistence, native Razorpay checkout, and physical-device behavior remain unverified.

No capture, payment failure, payment cancellation, real Razorpay webhook, reconciliation, refund, order row, restaurant acceptance, kitchen transition, delivery assignment, pickup, delivery completion, customer history refresh, or Realtime tracking was verified. The provider order is a synthetic pending sandbox order only.

## Current checks

- App/backend: **342 passed, 0 failed, 3 skipped**.
- Functions: **116 passed, 0 failed**.
- ESLint, app TypeScript, Functions TypeScript, staging configuration guard: passed.
- Android Stage 1 `assembleStage1`: **BUILD SUCCESSFUL**, 476 tasks (33 executed, 443 up-to-date).
- No production request, deployment, or data mutation. No COD migration change or execution.

## Remaining manual actions

1. In Razorpay Dashboard, select **Test Mode** → **Accounts & Settings** → **Webhooks** → **+ Add New Webhook**. Enter `https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-razorpay/webhook`, set the same secret already configured as staging `RAZORPAY_WEBHOOK_SECRET`, select `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`, then save. Follow Razorpay’s Test Mode dashboard verification prompt if shown. [Razorpay webhook setup](https://hdfcbank-collectnow-docs.razorpay.com/payments/dashboard/account-settings/webhooks/) · [Test and validate webhooks](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/validate-test/)
2. Resolve the Android Expo local runtime warning by launching a verified standalone Stage 1 build or a correctly secured development endpoint. Do not bypass the warning.
3. Complete provider checkout and lifecycle tests only after the app is safely accessible.

`DESII_WEB_ORIGIN` remains absent, so browser checkout is not allowed. The native Android path is blocked by the emulator warning. Day 5: **CONDITIONAL PASS**. Day 6: **NOT ELIGIBLE**. Production: **NO-GO**.
