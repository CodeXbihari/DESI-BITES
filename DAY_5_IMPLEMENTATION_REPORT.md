# DESI-BITES — Day 5 implementation and verification report

Date: 7 December 2026 (Asia/Kolkata)
Repository branch: `repair/supabase-verification-dec15`
HEAD before this report: `05cf38c Add staging notification isolation safeguards`

## Verdicts

- Day 3 closure: **CONDITIONAL PASS** (prior evidence; not re-run in full here).
- Day 4 closure: **CONDITIONAL PASS**.
- Day 5: **CONDITIONAL PASS** — safe local notification isolation and automated checks passed, but hosted payment, notifications, and order lifecycle are blocked by missing staging configuration and deployment prerequisites.
- Day 6 eligibility: **NOT ELIGIBLE** for implementation yet. This report only prepares the plan; do not start login changes until Day 5 blockers and external prerequisites are reviewed.
- Production: **NO-GO**.

## Current verified baseline

| Area | Result |
| --- | --- |
| Staging Supabase connectivity | Read-only Auth `/auth/v1/health` returned HTTP 200 in 956 ms; function inventory and migration ledger reads succeeded. |
| Staging functions | Only `desii-widget-auth` v9 and `desii-send-sms` v5 are active. No `desii-razorpay` or notification-dispatch function is deployed. |
| Notification readiness | SELECT-only check: Cron unavailable, `pg_net` unavailable, dispatch secret absent, 0 device registrations, 0 queued events, 0 sent deliveries, no active worker. Staging DB time zone UTC. |
| COD migration | `20261202000500` appears local-only; no remote version. It was not opened for execution, changed, or applied. |
| Automated checks | App/backend 340 total: 337 passed, 0 failed, 3 skipped. Functions: 116 passed, 0 failed. ESLint, app/Functions TypeScript, staging guard, diff check passed. |
| Android | Stage 1 offline Gradle build passed, 476 actionable tasks. Device menu/cart interaction passed, but restart persistence was blocked by an ambiguous Android app chooser. |
| Fresh dependency audit | Completed: 16 moderate, 0 high, 0 critical overall. `npm audit --omit=dev`: 3 moderate, 0 high, 0 critical. No compatible patch-only fix was identified; no dependency was changed. |
| Workspace | After the report-only checkpoint below, 172 earlier modified/untracked entries remain; earlier work was preserved. Isolated code checkpoint: `05cf38c`; report checkpoint: `4110b94`. Broad prior changes and updates to existing reports remain uncommitted. |

## Work verified in this continuation

- Staging API connectivity recovered/verified from the host. No production endpoint was contacted.
- Staging function and secret inventories were read; output included only function metadata and secret names. Values were not printed.
- A read-only notification readiness query established zero test-device tokens and zero notification work, and that Cron/pg_net/dispatch authorization are not configured.
- Staging migration ledger confirmed COD remains unapplied. No migrations were run.
- Re-ran app/backend tests, Functions tests, ESLint, both TypeScript checks, staging config validation and Stage 1 Android build.
- Re-ran native menu/cart interactions on the emulator: one synthetic dish added at ₹60, quantity changed to two (₹120), then decremented to an empty cart. A no-data-clear relaunch reached an Android chooser with two similarly named app handlers; the operator stopped, so cart persistence is not verified.
- Reviewed the Razorpay Edge Function and current provider documentation. The local implementation contains server-side quote-bound order creation, test-key prefix enforcement, payment signature + provider status checks, raw-body webhook HMAC validation, webhook event deduplication, duplicate capture tracking, owner membership checks for refunds/ledger, and idempotent refund reservation. These code paths were not executed against Razorpay and the Edge Function is not deployed to staging.
- The committed notification-isolation helper requires exact staging Supabase/Firebase project matching plus both synthetic UID and device-token hash allowlists; it defaults deny on missing or mismatched settings. Seven notification isolation tests pass in the full app/backend suite. No push was sent.

## Remaining workflow results

- Customer: synthetic menu and cart add/quantity/remove visible on emulator; not a verified customer-role login in this session. Checkout/address flow, account-switch cart isolation, persistence after relaunch, order history and cancellation remain open.
- Restaurant owner: protected dashboard/server role banner was observed previously. Owner payment ledger remains unavailable because `desii-razorpay` is absent (previous endpoint response was 404). No kitchen order action was performed.
- Delivery partner: previously observed protected dashboard is not equivalent to a full delivery-agent workflow. Availability, assignment, pickup, navigation, completion and earnings were not verified in this run.
- Order lifecycle: no order created. No kitchen transition, delivery assignment, tracking, history, duplicate order, or end-to-end role consistency test occurred.
- Payment: no test payment, webhook delivery, cancellation, failure, refund, or reconciliation call occurred.
- Notification: no device token, no Cron, no dispatch secret, no hosted dispatcher and no authorized synthetic device, so there was no FCM delivery test.
- Physical Android: not available/verified in this continuation. No device security warning was bypassed.
- Maps/navigation: no new validation; previous reports remain historical evidence only.

## Dependency analysis

A fresh registry audit succeeded. All 16 findings are moderate; 0 high/critical. Thirteen findings are in the Firebase CLI developer-tool dependency chain. The remaining three are `expo`, `@expo/fingerprint`, and `minimatch` in the Expo tooling chain; `npm audit --omit=dev` reports these same three, but no application-runtime execution path was demonstrated. Current installed Expo is 58.1.1 and registry reports the same latest Expo version; `@expo/fingerprint` 0.22.0 is also latest. Vulnerable minimatch/glob ranges in those chains have no safe in-major patched versions available from the registry snapshot. Firebase CLI has a newer 15.38.1 than installed 15.36.0, but its declared dependency ranges still include affected majors, and no tested targeted remediation was established. No forced update or override was applied. Treat all findings as open until compatible upstream fixes and reachability review are tested.

## Rollback and provenance

No schema, function, hosted setting or production change was made. No restore was performed. Current backup/PITR availability remains unconfirmed. Staging and production historical source Git SHAs remain unknown. `scripts/release-manifest.mjs` already provides a future clean-tree artifact manifest; current dirty worktree cannot produce a release stamp.

## Scope counts

- Day 4 workflow denominator: **6/13 verified** remains the conservative count. The cart UI controls worked, but no customer-role session plus app restart persistence was verified.
- P0/P1 checklist: **5/22 verified** remains the documented evidence-based count.
- Overall verified MVP: **5/22 checklist rows**, not a percentage of code complete.
- Day 5 acceptance tracks: local Razorpay safeguards/tests exist but hosted payment acceptance is blocked; FCM staging isolation code/tests pass but hosting/delivery is blocked; order lifecycle is not verified; audit refreshed but issues remain; recovery/provenance remain open. No end-to-end Day 5 track is declared complete.

## Remaining external requirements

1. Configure Razorpay test-only server secrets in the staging Supabase project: `RAZORPAY_KEY_ID` (`rzp_test_…`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and exact `DESII_WEB_ORIGIN`. Then review/authorize a staging-only deployment and test the sandbox.
2. Create a dedicated non-production Firebase staging project and register `com.desi.app.stage1`; use its real Stage 1 Google Services configuration. Current Stage 1 config identifies placeholder project `demo-desiibites-stage1`; the production config remains project `desi-bytes-dbc89` and must never be reused for staging sends.
3. Set staging-only dispatcher secrets securely: `DESII_ENVIRONMENT=staging`, `DESII_FCM_PROJECT_ID`, `FIREBASE_FCM_SERVICE_ACCOUNT_JSON`, `DESII_NOTIFICATION_DISPATCH_KEY`, `DESII_STAGING_ALLOWED_RECIPIENT_UIDS`, and `DESII_STAGING_ALLOWED_DEVICE_TOKEN_SHA256`. Configure Cron/pg_net only after the dispatcher is deployed and reviewed. Do not send until a synthetic device is enrolled and allowlisted.
4. Resolve the Android app chooser by checking package IDs/intent filters before resuming the device test.
5. Confirm backups/PITR through the Supabase project settings and rehearse recovery in a separate isolated project.

## Promotion decision

No change is eligible for production promotion now. The only isolated code checkpoint is local and not deployed. No production calls, data changes, payments, messages, or deploys occurred.

## Final follow-up evidence — 7 December 2026 (IST)

- Authenticated synthetic staging quote checks rerun: **6/6 passed** (published item; unavailable item; duplicate lines; ₹200 minimum and ₹0 delivery within 3 km; below-minimum rejection; out-of-radius rejection). The script was pinned to staging and created quotes only.
- Read-only aggregate query confirmed **0 orders, 0 payment intents, 0 payment webhook events** in staging.
- Read-only Supabase Auth health returned HTTP 200 in 956 ms.
- Both non-demo and demo staging web exports completed successfully to `/tmp/desii-day5-web` and `/tmp/desii-day5-demo-web`. These are build/export checks, not interactive workflow acceptance.

## Razorpay staging setup follow-up — 7 December 2026

- User-supplied Razorpay **test-mode** key ID and API secret were configured as server-side secrets in staging Supabase. A separate random webhook signing secret was also configured. Secret values were never printed, added to frontend configuration, or committed. Production secrets were not changed.
- Deployed only `desii-razorpay` to staging project `wfjsjsmbesykvvbcsqft`: v1 ACTIVE, `verify_jwt=false` as required for its self-verifying Firebase/PostgREST session and HMAC webhook paths. No database migration was applied.
- Hosted invalid-signature webhook probe returned HTTP 401. A correctly signed unrecognized no-op probe returned HTTP 200. Neither probe creates an order/payment record; they verify only the signature gate and function route.
- The exact deployed webhook URL is `https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-razorpay/webhook`. Razorpay Test Mode dashboard configuration is still pending: use the generated staging webhook secret and supported events `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`.
- `DESII_WEB_ORIGIN` remains unset because a staging website origin is not available. No authenticated customer session was available here, so no Razorpay provider API call, checkout, transaction, cancellation, failure, refund, or order workflow was performed. Razorpay is **deployed and secret-configured, but not end-to-end verified**.
- The private generated webhook secret is stored outside the repository in an owner-only temporary file. Do not share or commit it. After configuring the Razorpay Test Mode webhook, it may be removed once the matching setting is confirmed.

The overall Day 5 verdict remains **CONDITIONAL PASS** and production remains **NO-GO**. The new staging deployment is not production eligible until authenticated sandbox checkout and webhook delivery are tested end-to-end.

## Integration completion follow-up — 7 December 2026

- Staging project reference `wfjsjsmbesykvvbcsqft` is visible in the signed-in CLI. Secret-name check confirms the three Razorpay secrets are present; `DESII_WEB_ORIGIN` is **missing**. The test key originally supplied uses the `rzp_test_` prefix, and the function checks this prefix before payment actions. Remote secret values are not readable for verification and were not printed.
- Hosted authentication checks on the already-deployed v1: unauthenticated app payment action returned HTTP 401; unapproved browser preflight returned HTTP 403. Invalid webhook HMAC returned HTTP 401; a signed, unsupported no-op webhook returned HTTP 200 without writing. This confirms server-side rejection paths only.
- Static review found the provider-order recovery code used `orders?receipt=...`. Razorpay's documented Fetch All Orders API exposes time-window and pagination parameters; receipt is documented as a unique create-order reference, not a Fetch All Orders filter. A local change now searches by `from`/`to`/`count`/`skip`, caps lookup at 2,000 records, and fails closed rather than creating a new order when lookup is ambiguous. Five new lookup tests pass. This local fix and the corrected session error wording are **not deployed**; deployment requires the explicit staging approval specified in the task.
- Local Deno is unavailable (`deno` command not found). The already-hosted v1 deployment was active from the previous setup, but that does not compile or validate the new local change. Full Deno runtime validation is pending a staging-approved deployment/build check.
- Current automated verification: app/backend 342 passed, 0 failed, 3 skipped; Functions 116 passed, 0 failed; ESLint, app TypeScript, Functions TypeScript, staging config check, staging web export, and Stage 1 Android assemble passed. Android build used 476 Gradle tasks (27 executed, 449 up-to-date). These do not substitute for authenticated payment/order testing.
- No API transaction, payment, refund, customer order, restaurant acceptance, kitchen transition, delivery assignment, pickup, or delivery completion was performed. Synthetic authenticated sessions are unavailable in this run. Day 5 remains **CONDITIONAL PASS**; Day 6 eligibility remains **NOT ELIGIBLE**; production remains **NO-GO**.

## Authorized staging deployment and customer verification — 7 December 2026

- User-authorized deployment of only `desii-razorpay` completed against staging `wfjsjsmbesykvvbcsqft`. Previous deployment: v1. New deployment: v2 ACTIVE, `verify_jwt=false` with application session verification performed by the handler. Source revision: `eed9dc1`. Deployment time: `2026-12-07T15:08:23.300Z` UTC (`20:38:23.300` IST). Function resource ID: `4dc430c7-a75b-40c0-80ca-cbe9bd8e7316`; bundle SHA-256: `f5bdec1029c6b62729be1c893975d85d942f83068bb92f6f70fc0037fe3aefb5`. Supabase returned no separate deployment ID.
- Supabase's remote bundler accepted the function and all three assets (`index.ts`, `orderLookup.mjs`, `signatures.mjs`); v2 executed successfully in the hosted Deno Edge Runtime. Local `deno` remains unavailable, so no local `deno check` was run.
- Repeated staging probes: no-session app action HTTP 401; unapproved Origin preflight HTTP 403; invalid webhook signature HTTP 401; signed, unsupported no-op webhook HTTP 200. No Razorpay API call or database write was triggered by those probes.
- A genuine Supabase Auth session for synthetic Customer 1 passed Auth user lookup, `desii_provision_identity`, own-profile read, cross-account profile isolation, lack of staff membership, and owner-operation denial. An authenticated call to `desii-razorpay` with a nonexistent quote returned 404 after session verification; it created no quote, payment intent, payment, or order. The script signed out locally. The Android emulator displayed the existing synthetic owner dashboard; it was not used as customer-role evidence.
- Re-ran authenticated quote suite: **6/6 passed**. Read-only staging counts afterward: 0 orders, 0 payment intents, 0 payment webhook events, 15 quotes. These are quote records only.
- Android emulator Stage 1 package opened without a security warning, but its active session was OWNER; customer protected UI was not verified. Stage 1 assemble and staging demo/non-demo web exports passed.
- `DESII_WEB_ORIGIN` remains missing; no staging website origin was found in configuration. The previously exposed Razorpay credentials are not confirmed rotated. Therefore no provider API request, real sandbox payment, Razorpay dashboard webhook event, cancellation/failure, refund, reconciliation, or transaction-backed order lifecycle was attempted.
- Notification readiness remains false: dispatcher absent; Cron/pg_net absent; FCM service-account and dispatch/allowlist secrets absent; 0 devices, queued events, and sent deliveries. Targeted notification isolation tests passed 7/7; no push was sent.
- Automated tests on checkpoint `eed9dc1`: app/backend **342 passed, 0 failed, 3 skipped**; Functions **116 passed, 0 failed**. ESLint, both TypeScript checks, staging guard, web exports, Stage 1 Android assemble, and `git diff --check` passed. The checkout/order lifecycle remains unverified.
- Rollback for a function regression: re-deploy only the pre-fix function source from commit `04cbf7c` to the same staging project using a clean detached worktree and `supabase functions deploy desii-razorpay --use-api --remote=wfjsjsmbesykvvbcsqft`. No schema or secret rollback is needed. Do not run this unless a rollback is required.

Day 5 remains **CONDITIONAL PASS**. Day 6 remains **NOT ELIGIBLE**. Production remains **NO-GO**.

## Sandbox continuation — 7 December 2026

The user authorized use of the existing staging Razorpay Test Mode credentials without rotation for this sandbox session. With a genuine synthetic Customer 1 Supabase session, the hosted v2 function created a Razorpay order from a server-authoritative delivery quote for ₹240 (24,000 paise, INR). Razorpay returned a pending order; retrying the same quote returned the same payment intent and provider order, and the provider order payment-list lookup succeeded with no captured payment. No credentials or provider IDs were recorded in this report. The staging quote and pending payment intent remain as synthetic test records.

The server rejected an unpaid order confirmation (`23514` / verified payment required); the authenticated customer saw zero own orders afterward. The active synthetic owner could read one pending payment through the owner ledger; the customer was denied that owner-only ledger with HTTP 403. An invalid app payment signature was rejected with HTTP 401. No payment was captured, no application order was created, and no refund or real Razorpay webhook delivery occurred.

The Android emulator currently had the synthetic owner account. The owner screen displayed an access error, while the same mapped owner membership query and server-side owner payment ledger succeeded from staging API checks. Switching to Customer 1 led to the Expo local loading warning `127.0.0.1:8091/... Connection is not secure`; testing stopped without bypassing it. Android customer checkout, cart persistence, and payment UI therefore remain unverified.

Current rerun: app/backend **342 passed, 0 failed, 3 skipped**; Functions **116 passed, 0 failed**; ESLint, both TypeScript checks, and staging config guard passed. Android `:app:assembleStage1` passed (476 tasks; 33 executed). The current hosted function is v2 from `eed9dc1`; it was not redeployed during this continuation. Dashboard webhook setup and a verified staging web origin remain outstanding. Day 5 remains CONDITIONAL PASS; Day 6 NOT ELIGIBLE; production NO-GO.
