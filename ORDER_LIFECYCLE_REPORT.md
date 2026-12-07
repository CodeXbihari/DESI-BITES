# Order lifecycle verification — December 7, 2026

## Verified

- Existing staging quote acceptance evidence: 6/6, from the earlier December 6 hosted run. It covered published item quote, unavailable item rejection, duplicate item rejection, in-radius delivery with the ₹200 minimum and ₹0 fee, below-minimum rejection, and outside-3-km rejection.
- Current automated app/backend suite: 333 total, 330 passed, 0 failed, 3 skipped. Functions: 116 passed, 0 failed. Local SQL/function/client tests cover pricing validation, idempotent submission keys, payment callback/signature logic, status transitions and authorization boundaries. Those tests do not prove current hosted deployment.
- Cart persistence is implemented as a per-user local snapshot and covered by four new unit tests. A saved cart is not an order and its price is never trusted by the quote path.

## Not verified / no writes made

No current customer cart interaction, checkout quote request, order confirmation, payment, persisted order, order history refresh, owner acceptance, kitchen progression, delivery assignment, pickup, delivery completion, Realtime tracking or post-order customer view was run in this continuation. The emulator could not resolve the staging Supabase host and remained on the splash screen. No order or payment was created.

## Hosted creation path and blockers

The customer client uses Supabase RPCs for quote and order confirmation; Razorpay work is delegated to the `desii-razorpay` Edge Function. The function inventory failed with `TransportError`, so its current staging deployment and secrets could not be confirmed. Earlier evidence recorded that `desii-razorpay` was absent (HTTP 404) in staging. No sandbox key names or values were confirmed in this run. COD is explicitly excluded; its migration was inspected read-only to understand the application dependency, but was not changed, applied, or executed. Its current hosted state was not probed. No client-side order insertion or payment bypass was used.

## Result

Order lifecycle is **NOT END-TO-END VERIFIED**. The previous 6/6 quote checks remain quote-only and cannot satisfy order creation, payment, or fulfillment acceptance.

## Verification update — 7 December 2026 (IST)

No order was created and no payment was attempted. The staging Razorpay function is absent, so the authenticated payment/order endpoint cannot be exercised end-to-end. No direct database order insertion or payment-validation bypass was used. Therefore customer order history, owner kitchen transitions, delivery assignment, pickup/delivery status, realtime tracking, duplicate-order behavior and cross-role status consistency remain **unverified**. The COD migration was not inspected for execution, modified or applied. Native cart add/change/remove was verified using a synthetic menu item; cart persistence after restarting the app was not verified because of Android's ambiguous app chooser.

## Day 5 status — 7 December 2026

Staging still has no active Razorpay function; no approved alternate order creation was used. No order was placed, no database order row was created, and no payment was attempted. Kitchen/delivery/Realtime/history workflow remains unverified. The COD migration is local-only and unapplied. No direct database insertion or payment/RLS bypass occurred.

## Fresh staging quote/count check — 7 December 2026

Authenticated staging quote suite was rerun: **6/6 passed**, still quote-only. A separate read-only aggregate query reported 0 orders, 0 payment intents, 0 webhook events. Therefore quote validation is verified; order persistence and the subsequent lifecycle remain unverified.

## Day 5 final recheck — 7 December 2026

- `desii-razorpay` is now deployed on staging as v2 from source checkpoint `eed9dc1`. The endpoint passes unauthenticated 401, unapproved-Origin 403, bad-webhook-signature 401, and signed no-op 200 checks.
- A genuine synthetic Customer 1 session passed Supabase Auth, server identity mapping, own profile access, cross-account profile isolation, customer-without-staff-membership, and owner-only operation denial. The same session reached the payment function and a nonexistent quote returned 404; this did not call Razorpay or create a quote, intent, payment, or order.
- The guarded authoritative quote suite passed 6/6 using the synthetic customer. The read-only staging totals are 15 quotes, 0 orders, 0 payment intents, and 0 payment webhook events. No order rows were inserted directly.
- A device session on the Android emulator was an existing synthetic OWNER dashboard. It was explicitly not used as customer evidence; the Android customer sign-in and protected customer navigation remain unverified.
- Kitchen, order acceptance, delivery assignment, pickup, completion, customer order history/Realtime, refunds, duplicate actual payments, and refund reconciliation remain unverified because no verified provider sandbox transaction exists. Razorpay key rotation is unconfirmed and Test Mode dashboard webhook configuration remains pending. No COD path was tested or changed.

Order lifecycle remains **NOT END-TO-END VERIFIED**. No real order or payment was created.

## Sandbox provider-order follow-up — 7 December 2026

- A genuine synthetic staging customer session created a server-authoritative delivery quote for one synthetic menu line (₹240 / 24,000 paise, INR). The Razorpay v2 function successfully created a test provider order. A repeated request for the same quote recovered the identical intent and order; querying its provider payments returned pending/no capture.
- The unpaid `desii_confirm_paid_order` call was rejected with SQLSTATE `23514` (`Verified payment required`). The customer’s visible order list remained empty. No order row was created.
- Synthetic owner ledger access succeeded and returned one pending intent; the customer was denied owner ledger access with 403. Invalid client payment signature returned 401.
- This did not complete checkout. No captured or failed payment, cancellation, actual Razorpay webhook, refund, order acceptance, kitchen state, delivery assignment, pickup, delivery completion, order history update, or Realtime tracking was tested.
- Android: the current Stage 1 app was on the owner account. Switching toward Customer 1 encountered an Expo local runtime warning (`127.0.0.1:8091/... Connection is not secure`); testing stopped without bypassing it. Cart persistence/customer checkout are not verified.

Order lifecycle remains **NOT END-TO-END VERIFIED**.
