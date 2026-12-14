# DESI-BITES — Day 5 blocker register

Updated 7 December 2026 (IST). Staging only. Production remains NO-GO.

| Priority | Blocker | Evidence | Safe closure condition |
| --- | --- | --- | --- |
| P0 | Hosted payment/order acceptance | Staging `desii-razorpay` v2 is active and the three Razorpay test secret names are present. `DESII_WEB_ORIGIN` is absent, key rotation is not confirmed, and Razorpay Test Mode dashboard webhook setup is pending. No provider API call or authenticated checkout has run. | Confirm test-key rotation without sharing secret values; configure the Test Mode webhook with the generated staging secret and supported events; set the exact staging web origin if needed; then complete sandbox payment, webhook, refund and order persistence verification. |
| P0 | Razorpay order-recovery idempotency fix | Updated source deployed as v2 from `eed9dc1`. Five regression tests pass; hosted auth/origin/HMAC probes pass. A real provider lost-response retry has not been exercised. | With rotated test credentials and a synthetic customer quote, simulate a lost provider response and verify receipt recovery without duplicate payment/order creation. |
| P1 | Deno runtime validation | Local Deno CLI is unavailable. Supabase remote bundler accepted and deployed the source as v2, and hosted requests executed successfully; no local `deno check` was run. | Use remote v2 runtime results as current evidence; run a local Deno check if the supported runtime becomes available. |
| P0 | Complete order lifecycle | No order was created; kitchen and delivery states remain unverified. COD is excluded. | Use an approved synthetic flow backed by payment verification. Do not directly insert orders or touch COD migration. |
| P0 | Production identity/auth migration | Production and shared migration lineage still depend on the legacy Firebase subject mapping; staging has a Supabase Auth override for demo identity. MSG91 email flow is not implemented. | Day 6 plan and verified session issuance/identity mapping, followed by real RLS tests. No auth change today. |
| P1 | FCM staging environment | Staging app Google Services config points to placeholder `demo-desiibites-stage1`; no dedicated staging Firebase project/service account. | Create separate Firebase staging project/app, register package, configure test-only credentials and verify IAM. Never reuse production credentials. |
| P1 | Notification Cron/dispatcher | Staging SELECT-only readiness: pg_cron false, pg_net false, dispatch key false, 0 device tokens, 0 queued/sent notifications. Function absent. | Deploy audited dispatcher after project allowlists and secrets exist; install one reviewed staging schedule; test only synthetic recipient/device. |
| P1 | Native cart persistence | Add/quantity/remove UI works; relaunch showed chooser between two similarly named apps, so restoration is unverified. | Inspect exact installed application IDs/intent filters read-only; relaunch correct Stage 1 app and verify restored cart and account isolation. |
| P1 | Dependency advisories | Fresh npm audit: 16 moderate / 0 high / 0 critical; omit-dev audit: 3 moderate. Affected dependency lines lack verified compatible patch. | Monitor upstream fixes and assess Expo/minimatch/Firebase CLI paths; update only with compatibility tests. |
| P1 | Backup/PITR and recovery | No current backup/PITR evidence or isolated restore test. | Confirm project settings and run isolated non-production restore rehearsal. No production restore. |
| P1 | Deployed source provenance | Historical frontend/functions Git SHAs remain unknown. | Capture future deployment manifests and hosting IDs; do not infer from function version alone. |
| P2 | Provider / UI performance | Not measured this turn; no production-like workload test. | Profile after end-to-end staging route becomes available. |

## Update — 8 December 2026 (IST)

- **P0 — Android app launch:** a bundled staging APK avoids Metro/local HTTP, but emulator launch crashes with native SIGSEGV while Fabric registers `react-native-screens` `RNSFormSheetHostProps`. `react-native-screens` 4.31.0 was tested and reproduced the same crash; the project dependency is restored to Expo-recommended 4.30.1. No architecture/TLS/RLS bypass is applied. Resolve before device checkout.
- **P0 — Owner UI membership error:** hosted owner membership and owner ledger checks passed earlier. Android reproduction is blocked by the native app crash. Root cause of the UI/backend discrepancy remains unresolved; do not call this fixed.
- **P0 — Sandbox checkout/order lifecycle:** no payment was attempted this update. Existing pending provider test order evidence remains the only provider order. No capture, app order, kitchen, delivery, refund, or history event has been verified.
- **P0 — Test webhook:** exact staging URL and five requested events remain to be configured/confirmed in Razorpay Test Mode. No dashboard delivery evidence is available.
- No live transaction, production request/data change, notification send, COD change, or MSG91 implementation occurred.

Latest checks: app/backend 345 passed, 0 failed, 3 skipped; Functions 116 passed, 0 failed; lint, TypeScript, staging configuration and standalone APK assembly passed. The standalone build test is **not** a device runtime pass.

## Completed local safeguards

- Staging notification guard is committed at `05cf38c`; it pins the staging project, requires staging Firebase project consistency, and requires both synthetic UID and device-token hash allowlists.
- Seven notification isolation tests pass; no deploy or notification send occurred.
- Test baseline: app/backend 337 passed, 3 skipped; Functions 116 passed. Lint/types/build passed.

## Status update — 7 December 2026, after provider connectivity test

- Razorpay API connectivity and staging test-order creation are now verified. A ₹240 INR order is pending on one synthetic quote; same-quote retry returned the same provider order. This supersedes the earlier “no provider API request” wording above. No payment is captured and no application order exists.
- The unpaid-order guard is verified: order confirmation rejected the pending intent with `23514`; no customer order was returned. Owner payment ledger allowed the synthetic owner and denied the synthetic customer (403). Invalid payment signature was rejected (401).
- Still P0: complete app checkout with a successful sandbox payment; capture failure/cancellation results; configure and observe a genuine Test Mode webhook; verify reconciliation, duplicate delivery, refund and order persistence; then verify kitchen and delivery transitions. Dashboard setup and the authenticated Android customer flow remain blocked.
- The emulator displayed a local Expo “Connection is not secure” warning during customer account switch; no bypass was attempted. Native cart persistence and checkout UI are unverified.
- Latest checks: app/backend 342 passed, 0 failed, 3 skipped; Functions 116 passed, 0 failed; ESLint, app/Functions typechecks, staging guard and Android Stage 1 assembly passed.

## Authoritative update — 8 December 2026 (IST)

- **Resolved for staging — standalone launch and order projection:** Stage 1 standalone now builds and launches without the previously observed SIGSEGV. The Razorpay-only staging `orders` schema intentionally lacks `payment_method` while COD is excluded. The mapper was corrected and regression tested; the verified paid order is readable in customer and owner UIs.
- **Verified — payment/order and partial lifecycle:** one native Razorpay Test Mode ₹200 transaction was server-verified and persisted; owner advanced it to Food ready and assigned the synthetic delivery agent; delivery account had server-verified access, saw the order and accepted it.
- **Still P0 — webhook dashboard path:** sanitized request logs show provider webhook requests to a URL with an encoded `Copy webhook URL` suffix returning 401. Correct endpoint to exactly `https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-razorpay/webhook`, then verify signed delivery, deduplication and retries.
- **Still P0 — lifecycle remainder:** the customer/owner/agent order-state workflow through Delivered is verified. Live Realtime with the customer screen open, GPS synchronization, failed/cancelled/duplicate/refund/reconciliation cases remain untested. No second payment/order was initiated.
- **Owner membership issue:** current native owner flow displays Server verified and loads the order; historical root cause is unknown.
- **Current checks:** app/backend 349 passed, 0 failed, 3 skipped; Functions 116 passed; lint/typecheck and standalone Android build passed. Worktree remains dirty and uncommitted.

## Final verification continuation — 8 December 2026 (IST)

- **Webhook endpoint — URL fixed / delivery NOT VERIFIED:** Test Mode dashboard displays the exact staging URL and five supported events. Prior sanitized logs recorded an encoded `Copy webhook URL` suffix. Because the handler matches only a path ending in `/webhook`, that malformed path fell through to app-action authentication and returned 401 for missing Bearer auth. Current saved URL no longer has the suffix. A deliberate invalid-signature request to the correct path returned the expected HMAC-gate 401. No valid signed delivery/replay was observed.
- **Payment cases — OPEN P0:** no second payment was created. The existing successful ₹200 Test Mode payment/order remains the only captured checkout evidence. Failed/cancelled, duplicate, timeout, refund, reconciliation and recovery scenarios are not verified.
- **Order lifecycle — partial PASS:** historical staging evidence covers paid order through delivered. Realtime while customer stayed on the order screen and location tracking were not tested.
- **Notifications/GPS — OPEN P1:** no staging notification send or hosted tracking test; Mappls browser fallback is not native turn-by-turn evidence.
- **Environment — open:** `DESII_WEB_ORIGIN` is absent, so browser checkout remains unavailable. Staging Supabase secrets could be inventoried by name; secret values were not read into reports.
- **Build/runtime — partial PASS:** Stage1Standalone Gradle build succeeded and the updated package stayed foreground/alive on emulator without observed fatal logs. Physical Android and visual workflow acceptance are outstanding.
- **Regression:** 349/0/3 app/backend, 116/0 Functions, lint, both TS checks and diff check passed. Three skipped tests are opt-in remote import reconciliation against production and were correctly not enabled.

Day 5 CONDITIONAL PASS; Day 6 NOT ELIGIBLE; Production NO-GO.
# 2026-12-08 evidence update

- Staging Razorpay function is ACTIVE v2; three Razorpay secret names are present, without reading their values. `DESII_WEB_ORIGIN` is missing.
- Provider-signed webhook replay, secret-match verification, DB idempotency/concurrency, payment reliability/refund and reconciliation remain **BLOCKED/NOT TESTED**. Browser host unavailable; no authenticated staging checkout was attempted. No new payment was created.
- Emulator available; the current Stage 1 screen has the existing ₹200 cart estimate and synthetic menu. It was left untouched. Physical Android device not connected.
- Local focused signature/order-lookup tests: 6 passed, 0 failed. No deployed-function fix or production change made.
# Final release gate — 9 December 2026

- **Webhook configuration verified:** Razorpay Test Mode, exact staging URL, enabled, five expected events. Secret value remains masked and secret correspondence is not proven.
- **Webhook delivery remains P0:** selected configuration view has no delivery/replay history. Staging ledger baseline is 0 webhook events, 0 duplicate captures, 0 refunds. No event replay, valid provider signature or processing transaction was observed.
- **Payment lifecycle remains P0:** no fresh authenticated checkout, failure/cancel, refund, timeout, retry or reconciliation run. Aggregate staging DB currently has 1 completed/paid order and 1 paid + 1 pending intent; no changes made.
- **Browser remains blocked:** no authorized staging web origin; `DESII_WEB_ORIGIN` absent.
- **Android remains partial:** build passes; current USB device is unauthorized; no physical flow executed. Prior emulator screenshot only verified home/menu.
- **Quality gate:** app/backend 349 pass/0 fail/3 skips; Functions 116/0; lint, app/Functions typechecks, Gradle Stage1Standalone build and diff check pass. Fresh npm audit blocked by registry DNS; prior audit was 16 moderate, 0 high/critical.
- **Workspace:** 183 dirty entries; no staging/commit. Day 5 CONDITIONAL PASS; Day 6 NOT ELIGIBLE; Android PARTIAL; production NO-GO.

### Connectivity/device/worktree recheck — 9 December 2026

`npm ping` and `npm audit` fail at DNS (`ENOTFOUND`); staging Supabase DNS and CLI transport also fail. Browser access is unavailable. ADB sees the phone as unauthorized. The worktree still contains 183 pre-existing entries, including a 4,737-file untracked snapshot and unexecuted Day 6 auth/production SQL artifacts. Nothing was staged or deleted. Day 5 remains 14/40; remaining groups are blocked as described in the continuation report.

## Recheck — 9 December 2026

Full app tests remain 349/0/3; Functions 116/0. Lint, app and Functions typechecks, web export, six focused Razorpay tests, and the Stage1Standalone build passed. Fresh ADB inventory reports the USB phone unauthorized. Browser tooling and staging hostname resolution were unavailable, so no webhook replay or hosted request was completed. The registry DNS failure prevented a fresh npm audit. No payment, refund, hosted mutation, or deployment occurred. See the continuation report for exact command evidence.

### Latest sign-in and release-gate follow-up — 9 December 2026

- **P1 staging demo sign-in diagnosis:** user reported sign-in failed. App code hid all provider errors behind the same message. Safe status-category mapping and three regression tests added; focused tests 3/3 and app typecheck passed. Actual Supabase Auth response remains unknown; user password was not inspected/reset. Host HTTPS health probe fails at DNS, while Android hostname ping succeeds (not an HTTPS test).
- **Android:** ADB reports the USB device authorized; an earlier Stage1 APK install/demo-picker display is documented. The current foreground package was WhatsApp, so device interaction stopped. No updated APK installed and no protected role workflow verified after the reported failure.
- **Razorpay:** Test Mode dashboard shows exact staging webhook URL and five expected events, with secret masked. No event delivery/replay or hosted signature/database/idempotency evidence; no payment/refund created. Local synthetic fixture tests 2/2 do not count as hosted acceptance.
- **Connectivity/worktree/browser:** workstation Supabase and npm DNS failures persist; exact staging web origin absent; full 183-entry semantic review incomplete. No additional Day5 checkpoint awarded.

Day 5 **CONDITIONAL PASS** · Day 6 **NOT ELIGIBLE** · Android **PARTIAL** · Production **NO-GO**.

The error-message fix has now been bundled into a successful local staging Stage1Standalone APK build (814 tasks; 31 executed). It was deliberately not installed because the phone was in WhatsApp, not Desi Bites. Full app tests now report 354 pass/0 fail/3 skips; lint, app typecheck and diff checks pass.

### Android staging connectivity/auth recovery — 9 December 2026

ADB authorization confirmed; Stage 1 APK was reinstalled with `adb install -r` and app data preserved. Current bundle contains the correct staging Supabase URL and publishable key, verified without printing either. Android Chrome reached the staging Auth health endpoint over a secure connection; the unauthenticated request returned Supabase’s “No API key found” JSON, proving DNS/TLS/HTTP reachability but not Auth login. No sign-in attempt after the updated build has been reported, so account/password/session cause is still undetermined. Await one attempt in the app, without sharing the password.
