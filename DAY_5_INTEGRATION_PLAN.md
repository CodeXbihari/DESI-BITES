# Day 5 integration prerequisites — staging only

Day 5 is **NOT ELIGIBLE** until the Day 4 order path, RLS/role and device gates are reviewed. This is a preparation plan; no Day 5 payment or notification integration test was performed.

## Razorpay sandbox

1. Restore authenticated read-only Supabase CLI access to staging `wfjsjsmbesykvvbcsqft` and verify deployed function names and secret names without printing values.
2. Obtain/confirm staging-only Razorpay Test Mode key ID, API secret and a separate webhook secret through Supabase Edge Function Secrets. Reject any live-mode key; local function code requires `RAZORPAY_KEY_ID` beginning `rzp_test_`.
3. Confirm `SUPABASE_URL`, direct `SUPABASE_DB_URL`, and exact `DESII_WEB_ORIGIN` on the server. Never place the secrets in Expo configuration.
4. Review the exact function and associated migrations; ensure COD remains excluded. Deploy only the named function to staging after deployment approval and verify its source revision.
5. Configure the Razorpay Test Mode webhook to the staging function URL with only supported events; test signature rejection, captured/failed/cancelled, duplicate delivery, idempotency, and refunds with sandbox payment instruments.
6. Reconcile provider and database records. Do not use a real customer order or live payment.

## Notifications

The existing dispatcher is not suitable for synthetic-only staging deployment as written: it reads the global ready-delivery queue, uses Firebase project `desi-bytes-dbc89`, and contains no synthetic UID or approved-device recipient filter. A dispatch key protects invocation but does not constrain recipients. Before deployment, isolate staging FCM credentials/project and constrain recipient selection to known synthetic accounts and test devices at the database/dispatcher boundary. Verify Cron schedule and retry/idempotency without sending to production devices. Keep real notification delivery disabled until the allowed test devices are explicitly confirmed.

## Current blockers

- Staging function/secrets inventory currently fails with Supabase CLI `TransportError`.
- Android emulator cannot resolve the staging Supabase hostname.
- No order lifecycle was exercised and no staging Razorpay transaction was attempted.
- No notification was dispatched.

MSG91 Email OTP stays scheduled for Day 6. No production deployment or live payment is authorized by this plan.

## Readiness update — 7 December 2026 (IST)

Day 5 is **NOT ELIGIBLE**. Razorpay hosted sandbox is blocked because staging has no active `desii-razorpay` Edge Function and required test secrets are absent; no payment attempt was made. Local Razorpay unit coverage verifies server-side order data/signature handling/idempotency, but does not prove hosted behavior. Staging FCM dispatch is safer in local source after the environment/project and synthetic-user/device allowlist guard; the new seven regression tests pass. Do not deploy or send until a separate staging Firebase project/app, authorized service account and staging-only allowlists are provisioned. Production Firebase credentials must not be used. No real users were notified.

## Actual staging readout — 7 December 2026

The prior inventory TransportError is superseded by a successful read-only staging inventory. Active functions: widget-auth v9 and send-sms v5 only. Razorpay secrets are absent; payment function absent. Read-only notification readiness returned Cron=false, pg_net=false, dispatch-key=false, device registrations=0, queued/sent=0. Local notification isolation tests pass, but no function deployment or send is authorized/possible yet. See `RAZORPAY_INTEGRATION_REPORT.md` and `NOTIFICATION_INTEGRATION_REPORT.md`.

Additional fresh staging evidence (7 December): quote checks passed 6/6; staging aggregate counts remain 0 orders, 0 payment intents, 0 payment webhook events. Demo and non-demo exports passed. No order/payment/notification was created or sent.

## Razorpay setup follow-up — 7 December 2026

The user-provided test-mode credentials and a distinct generated webhook secret are now configured in staging Supabase; `desii-razorpay` was deployed as v1 ACTIVE. An invalid webhook signature was rejected with HTTP 401, and a signed no-op event was acknowledged with HTTP 200. These are handler checks only, not a transaction test. The exact webhook endpoint is `https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-razorpay/webhook`. Still required: configure that URL and matching secret in Razorpay Test Mode, use only supported events, provide a staging web origin if browser checkout is needed, and complete an authenticated sandbox checkout and order/payment lifecycle. No payments, refunds, or real orders have been created. Production remains NO-GO.

Latest source review found and fixed locally the order recovery path's unsupported `receipt` list filter. The revised helper uses documented time-window pagination and fails closed at its bound; five regression tests pass. The deployed v1 still contains the previous code. Because explicit deployment approval is required, this version was not uploaded. `DESII_WEB_ORIGIN` is absent, so web-origin checkout remains blocked; native-originless requests still require an actual authenticated Supabase session. Local Deno is unavailable. Additional local checks passed: app/backend 342 passed / 0 failed / 3 skipped, Functions 116 passed / 0 failed, lint, app and Functions typechecks, staging config guard, web export, and Stage 1 Android assemble. No payment/order lifecycle test was run.

## Final staging update — 7 December 2026

The attachment authorized deployment, so only `desii-razorpay` was deployed to staging as v2 from `eed9dc1`. Supabase's remote bundler accepted the Edge Function and the hosted Deno runtime passed route probes. New v2 auth/origin/HMAC checks returned 401/403/401 as expected; signed no-op returned 200. A real synthetic customer session passed backend identity/RLS checks, and 6/6 authoritative quote tests passed. Staging currently has 15 quotes and 0 orders, payment intents, or webhook events. No Razorpay API request, real payment, refund, order, or notification was made. Key rotation is not confirmed; `DESII_WEB_ORIGIN` is absent; Razorpay dashboard webhook configuration remains pending. Day 5 stays CONDITIONAL PASS, Day 6 NOT ELIGIBLE, production NO-GO.

## Sandbox continuation result — 7 December 2026

The prior “no provider call” statement above is superseded: user-authorized staging-only credentials were used through the existing v2 function. A synthetic customer quote of 24,000 paise produced a pending INR Razorpay test order; same-quote retry recovered the same provider order, and provider payment lookup succeeded with no capture. No actual payment or application order was created. The paid-order RPC correctly rejected the unpaid intent.

Remaining: use the Razorpay Test Mode dashboard to configure the staging webhook; complete sandbox success/failure/cancel via the app; verify actual provider webhook, idempotency, reconciliation, refund and full kitchen/delivery order lifecycle. Native Android customer login encountered a local Expo “Connection is not secure” warning; it was not bypassed. Notification setup remains blocked on a separate staging Firebase project and allowlisted synthetic device.
