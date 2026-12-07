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
