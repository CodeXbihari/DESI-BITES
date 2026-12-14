# Day 3 continuation — December 5, 2026

**Decision: CONDITIONAL PASS for Day 3 engineering. Production: NO-GO.** This report continues from `9044eec` and supersedes older counts and staging-shop status where they differ. It does not certify production readiness.

## Workspace and checkpoint

- Starting branch: `repair/supabase-verification-dec15`; starting checkpoint: `9044eec`.
- The workspace had extensive pre-existing modified, deleted, and untracked authentication, frontend, native, database, and documentation files. They were preserved. No reset, cleanup, overwrite of application work, or conflict resolution was performed.
- A focused checkpoint will include only the Day 3 continuation scripts, tests, evidence, and documentation. The rest of the dirty workspace remains separate and uncommitted.
- No hosted production schema/data/configuration or traffic was changed.

## Dependency security

The latest recorded `npm audit` evidence is **0 critical, 0 high, 16 moderate**. The original critical/high entries have been reduced with targeted compatible updates, including the reviewed `tar` v8 override, a terser patch, and nested gaxios patches. No blanket force update or Expo/React Native downgrade was used. The remaining moderate entries are mostly transitive parent-chain advisories; compatible upstream fixes were unavailable in the inspected dependency ranges, and proposed nonexistent/downgrade versions were rejected. Reachability and compatibility limitations remain documented in `DEPENDENCY_SECURITY_REPORT.md`; the 16 entries are not claimed harmless or closed.

## Hosted staging and production comparison

Latest metadata snapshot: staging project `wfjsjsmbesykvvbcsqft`; production `cxqulxxpaorglpwowaoq`. Aggregate evidence is in `docs/day3-continuation-database-comparison.json`; it supersedes the earlier 21-migration snapshot in `docs/day3-hosted-comparison.json`.

| Measure | Staging | Production |
|---|---:|---:|
| Application tables, public + private | 41 (14 + 27) | 38 (14 + 24) |
| Public tables with RLS enabled | 14/14 | 14/14 |
| Public RLS policies | 14 | 14 |
| Check / FK / PK / unique constraints | 149 / 76 / 151 / 77 | 146 / 73 / 149 / 76 |
| Indexes / triggers / database functions | 78 / 10 / 45 | 73 / 10 / 43 |
| Recorded migrations | 22 | 19 |
| Menu rows / orders | 8 / 0 | 122 / 2 |
| Edge Functions | SMS v5, widget-auth v9 | Firebase-auth v8, Razorpay v7, notification-dispatch v7 |

All 19 production migration versions were present in staging. Staging has three additional versions: `20261204000100`, `20261205000300`, and `20261205000400`. The earlier aggregate file predates the latest staging version. Platform versions and hosted function hashes do not identify their source Git commits. Historical deployed frontend and Function revisions therefore remain unknown. Staging still has no Razorpay or notification-dispatch Function. No production data was read into or copied to staging.

The idempotent seed at `supabase/seeds/day3-synthetic.sql` contains two synthetic staging shops, one category and four menu rows per shop (one unavailable per shop), explicit prices/availability and required relationships. It uses conflict-safe inserts/updates and does not fabricate Auth users, roles, payment or order rows. The staging counts are 8 menu rows, 6 published-and-available rows, and zero orders. Reapplying it was previously observed without duplicate rows; local regression checks now assert the conflict/idempotency and staging scope. The seed is not run against production.

## Day 4 quote readiness operation

The user-authorized staging test shop `qa3-restaurant` (`Synthetic Day 3 Restaurant`) now accepts orders and delivery for controlled Day 4 tests. Only this synthetic staging shop was changed. It uses the previously provided pickup coordinates (12.916906491090993, 77.51384859428826), a 3 km radius, ₹200 minimum, and ₹0 fee. The separate staging shop `desi-bites-staging` remains closed for orders and delivery; production `desi-bites-cafe` was not changed.

The actual hosted quote checks passed 6/6: valid pickup quote, unavailable item rejection, duplicate-line rejection, in-radius delivery quote with the free fee, under-minimum rejection, and outside-radius rejection. The test created **zero orders**, attempted **zero payments**, and sent **zero notifications**. Quote persistence is short-lived; this does not prove the subsequent payment/order persistence workflow.

The staging-only SQL operation is guarded by an exact project reference and synthetic shop ID/name. Its dry-run and post-change checks verify target identity and the approved values. The direct production reference is rejected before any CLI command. Related files: `scripts/enable-staging-day4-shop.mjs`, `supabase/operations/staging-day4-enable-synthetic-shop.sql`, `scripts/verify-staging-day4-quotes.mjs`.

## Hosted identity/RLS checks

The initial continuation run used genuine Supabase-issued staging sessions for the six existing demo accounts. **53 checks passed**. This includes a fresh direct `orders` insert denial for each of the two customers, two owners, and two delivery agents (6/6 denied by RLS). Profile ownership, cross-account reads, role escalation denial, owner/shop boundaries, delivery membership/destination reads, customer address CRUD, refresh/logout, and order visibility were exercised. No order row was created.

Two checks could not be refreshed in that run: changing one allowlist expiry and restoring it requires an authenticated Supabase CLI database session; obtaining production's public API key for the cross-project token rejection probe also requires CLI access. `supabase projects api-keys` reported no CLI access token. The committed baseline report at `9044eec` records the earlier 49-check run, including a staging JWT rejected by production with HTTP 401; this continuation does not claim a fresh repeat of that cross-project check. A later attempt to rerun the full suite stopped before any checks when provider sign-in failed; no reason was established and no sensitive error text was persisted. The previous 53 passes remain the valid evidence for that run; the later aborted attempt is not counted as a test.

The separately started natural-JWT-expiry test must finish before expiry/refresh-after-expiry can be claimed. It observes a real provider token expiry, sends a read-only PostgREST request before/after expiry, refreshes through Supabase Auth, and does not alter JWT settings or print tokens. Its final result is pending in the current workspace session.

## Identity, UI and transaction limits

- Staging uses a trusted Supabase Auth subject-to-application-UID mapping; shop membership remains the role authority. Existing Firebase customer/owner/delivery account ownership and any production identity migration have not been proven end-to-end. The staging demo identity map is not a production migration.
- A staging verified-email staff contact path exists, but the legacy Firebase phone/account dependency and production compatibility still require Day 6 identity acceptance. No login implementation or MSG91 configuration changed in this continuation.
- Hosted schema metadata includes paid-order confirmation and payment-ledger functions/tables, but no order persistence transaction was invoked. Staging has no deployed Razorpay Function, so the quote checks do not establish order creation. The local Razorpay source still calls the session UID RPC while its safe error text says “Firebase sign-in”; verify this identity boundary against Supabase-authenticated staging sessions before any Day 5 deployment.
- The Stage 1 Android native build passed: `./gradlew --offline --no-daemon :app:assembleStage1` (`BUILD SUCCESSFUL`, 476 actionable tasks). It is a debug development build, not a signed release.
- Owner and delivery protected screens were not visually accepted on the emulator. An Android security warning was visible; it was not dismissed or bypassed. Physical-device protected acceptance remains blocked by the existing security warning. The prior customer protected-home result remains as recorded in `STAGING_DEMO_REPORT.md`.
- No hosted order was persisted, no kitchen or assignment workflow was completed, and payment/notification integrations were not tested. Staging does not have the Razorpay or notification dispatcher Function. These remain Day 4/5 work, and payment completion cannot be claimed from quote checks.

## Automated verification

| Check | Result |
|---|---|
| App/backend suite | 299 total: 296 passed, 0 failed, 3 skipped |
| Functions suite | 116 total: 116 passed, 0 failed, 0 skipped |
| Combined | 412 passed, 0 failed, 3 skipped |
| ESLint | Passed |
| App TypeScript | Passed |
| Functions TypeScript | Passed |
| Staging configuration guard | Passed; selected staging endpoint, authentication not asserted |
| Android Stage 1 build | Passed, debug/development variant |
| Staging web export | Passed to /tmp/desii-day3-staging-web |

The three skips remain the documented opt-in read-only production import-snapshot checks; they are not hosted acceptance tests. `npm run check:staging` reported `authenticationVerified:false` and `productionReleaseApproved:false`.

## Remaining blockers and next work

1. Finish the natural JWT expiry test and obtain Supabase CLI access for the two blocked hosted checks; do not paste a CLI token into chat.
2. Review the emulator security warning outside the app before attempting owner/delivery protected screens. Do not bypass it.
3. Verify the hosted seeded catalog in the UI and finish cart, address, owner menu/kitchen, delivery assignment/status, and realtime flows. Do not create paid orders until Day 5 sandbox integration is configured and tested.
4. Day 5: provision staging-only Razorpay test secrets/function and notification dispatch/Cron/FCM prerequisites; test callbacks, replay, refund, retry and receipts.
5. Day 6: MSG91 Email OTP and verified legacy identity migration; no auth/login changes were made here.
6. Day 7: source revision/artifact provenance, full device acceptance, backup/restore and production promotion review. No production deploy is eligible now.

**Day 3 verdict: CONDITIONAL PASS. Production verdict: NO-GO.**

## Day 5 prerequisites: Razorpay sandbox and notifications

These are configuration requirements inferred from the current Function source; they are not deployed or verified in staging yet.

### Razorpay

- Deploy the reviewed `desii-razorpay` Function to staging only after confirming its Supabase identity RPC is compatible with staging sessions. The current staging Function inventory does not include it.
- Add server-side staging secrets only: `RAZORPAY_KEY_ID` (test key beginning `rzp_test_`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_DB_URL`, `SUPABASE_URL`, and `DESII_WEB_ORIGIN`. Never put the secret or database URL in Expo variables. The source refuses to start a provider action unless the key ID is a test key.
- After deployment, the webhook endpoint will be `https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-razorpay/webhook`. Configure the Razorpay dashboard to send `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`. This is a candidate URL only; it is not currently live because the Function is absent from staging.
- Run checkout, signature mismatch, canceled/failed payment, duplicate webhook, refund and replay tests only with sandbox credentials. Do not enable live payments or send an order to the kitchen before server confirmation.

### Notifications / FCM

- Stage the dispatcher Function first and keep the service-account JSON and dispatch key in Supabase Function Secrets. The source requires `SUPABASE_DB_URL`, `DESII_NOTIFICATION_DISPATCH_KEY` (at least 32 characters), and `FIREBASE_FCM_SERVICE_ACCOUNT_JSON` for Firebase project `desi-bytes-dbc89` with the FCM messaging permission.
- Store the same dedicated dispatch key in Supabase Vault as `desii_notification_dispatch_key`. The Cron installer is deliberately guarded: it requires a successful manual test-device delivery before it schedules one-minute dispatch, and requires `pg_cron`/`pg_net`.
- Use only controlled staging test devices/tokens. Verify retry/idempotency, foreground/background receipts and token cleanup before scheduling. No notification was sent during Day 3.

Both integrations remain Day 5 tasks. They are not included in the Day 3 pass decision.

## Final Day 3 re-verification — December 6, 2026 (Asia/Kolkata)

This section supersedes the earlier pending hosted checks and previous local test counts. Machine-readable results are in `docs/day3-final-verification-2026-12-06.json`. The starting checkpoint for this final pass was `3072516`; the pre-existing user worktree changes remain preserved and are not treated as a release snapshot.

### Staging access and role checks

- `supabase --version` returned 3.5.0. The authenticated CLI project listing confirmed staging `wfjsjsmbesykvvbcsqft` and production `cxqulxxpaorglpwowaoq` as separate active projects. No project was linked or migrated by this pass.
- The two previously CLI-blocked checks now pass: the agent allowlist-expiry negative test, with restoration, and production REST rejecting a genuine staging JWT with HTTP 401.
- The first repeat exposed that synthetic `agent2` had an expired staging-only demo allowlist: password sign-in succeeded, but trusted identity mapping correctly failed. Only that existing synthetic identity's expiry was renewed to December 12, 2026 UTC; its role, UID mapping, shop membership and both shop records were not changed. The negative expiry test then expired it temporarily and restored the active timestamp. This was a staging-only access change; production was untouched.
- Final hosted role run: **55 passed, 0 failed**. All six genuine staging accounts signed in, mapped to their existing synthetic application identities, passed role-specific access checks after refresh, and were denied direct order insertion (6/6). Logout/refresh-token revocation passed for six accounts. The production token rejection probe returned HTTP 401. No credentials or tokens were printed.
- Hosted quote validation passed **6/6** for pickup, availability, duplicate lines, delivery radius, minimum and free delivery fee. It created no orders and attempted no payments.

### Current database state

Read-only hosted metadata matches the prior table/RLS/index/trigger/function inventory: staging 14 public + 27 private tables, 14/14 public RLS-enabled, 14 public policies, 78 indexes, 10 triggers and 45 application functions; production 14 public + 24 private tables, 14/14 public RLS-enabled, 14 policies, 73 indexes, 10 triggers and 43 application functions. The application-schema-only constraint query is scoped to `public` and `desii_private`; its counts are recorded separately in the JSON because they are not directly comparable to the earlier all-schema aggregate.

Staging still has 22 recorded migrations and production 19. Staging has the three expected staging-only versions `20261204000100`, `20261205000300`, and `20261205000400`. The COD migration `20261202000500` remains pending in both projects and was not applied, edited or deployed.

Final staging aggregate: 2 shops, 8 menu rows (6 published/available), zero orders, payment intents, refunds, webhook events or notification rows. `qa3-restaurant` retains the authorized 3 km / ₹200 / ₹0 delivery settings. The separate `desi-bites-staging` shop remains closed for ordering and delivery. The synthetic customer test addresses were deleted. Production aggregate remains 1 shop, 122 menu rows, 2 orders and 2 payment intents; no production row-level data was queried and production was not changed.

Current hosted functions remain staging SMS v5 and widget-auth v9; production Firebase-auth v8, Razorpay v7 and notification-dispatch v7. These are platform versions, not source Git revisions. Historical staging and production source revisions remain unknown. Production's email identity migration is not applied or verified.

### Session expiry and Android device

- Natural expiry is **still running**, so no expiry or post-expiry refresh result is claimed yet. The strengthened run issued a genuine staging customer token at `2026-12-05T19:17:21.241Z`, with signed expiry `2026-12-05T20:17:21Z`. It waits until 30 seconds after expiry, checks the expired token against Supabase Auth and the protected profile resource, then verifies refresh and profile access. This check is staging-only and read-only.
- ADB read-only inspection found the connected `RMX5268IN` device on Android 16/API 36. The installed `com.desi.app.stage1` is version 1.0.0, debuggable and installed with no installer package recorded. The APK v2 signature is valid but uses the Android debug certificate; the APK also has Stage 1 cleartext traffic enabled, and ADB install verification is enabled on the phone. These facts make a sideloaded developer build a plausible source of the earlier OS warning, but the warning was not visible or reproduced, so its exact cause is **unconfirmed**.
- `./gradlew --offline --no-daemon :app:assembleStage1` succeeded (476 actionable tasks; 27 executed). `packageStage1` was up-to-date; the existing APK's timestamp and hash did not change. This is a debug development-client artifact, not a fresh signed release build. The phone was foregrounded on Instagram, so it was not launched or interrupted. Owner/delivery protected-screen acceptance is still pending; no security warning was bypassed.

### Re-run checks and release blockers

- App/backend: **297 passed, 0 failed, 3 skipped** (300 total). Functions: **116 passed, 0 failed**. ESLint, app and Functions TypeScript checks, staging environment guard, web export, and `git diff --check` passed. The three skips are the documented opt-in production import-snapshot checks.
- `npm audit` reports 0 critical, 0 high and 16 moderate advisories (exit code 1 because advisories remain). No force upgrade or SDK downgrade was applied.
- Backup CLI reports WAL-G enabled but no listed physical backups and PITR disabled for both projects. No restore test evidence exists. Production signing is still configured to the debug key; `.env.production` is absent and the production Supabase publishable key/schema-ready gate are not configured. These are release blockers.
- Razorpay and notification functions remain absent from staging, so there is no sandbox transaction, webhook/refund, Cron or push-receipt acceptance. MSG91 Email OTP remains Day 6. No protected order/kitchen/assignment/tracking workflow was started as Day 4 work.

**Final Day 3 assessment while expiry is pending: CONDITIONAL PASS. Production: NO-GO. Day 4 is not eligible to begin until the expiry result and Android owner/delivery acceptance blocker are reviewed.** A final status update must replace this pending expiry statement after the natural-expiry process ends.

## Device and expiry follow-up — December 6, 2026

This is the latest addendum; its results supersede earlier app test totals and the Android “not opened” observation above.

- On the physical RMX5268IN / Android 16 device, Stage 1 opened to the staging demo picker without showing a security warning. The synthetic owner account signed in through Supabase Auth and mapped to `qa3-owner`. Before the fix it landed on customer home with no “Shop administration” entry.
- A minimal staging-flagged AppContent route now enters the owner workspace only after `createAdminApi(...).access()` returns the signed-in UID and role `owner`. The current Metro bundle was loaded and the protected owner dashboard was then accepted on device: it showed the synthetic restaurant, “OWNER,” “Server verified,” and zero orders. No shop, order, or payment writes were made. The existing delivery route was not changed.
- One “Edge Function returned a non-2xx status code” banner appeared once in the owner UI and was dismissed. Its triggering request/source is not established and remains an unresolved issue. Delivery UI acceptance was not reached: the phone foreground changed to Snapchat during account switching, so device input stopped. A fresh user-controlled return to Stage 1 is required for the delivery check.
- The first real one-hour JWT probe reached signed `exp` + 30 seconds. Supabase Auth rejected the token, but PostgREST returned HTTP 200 with the one own-profile row. This fails the strict +30-second check. Supabase notes that servers can be out of sync by tens of seconds; that is a possible explanation, not a proven diagnosis ([Supabase session guidance](https://supabase.com/docs/guides/auth/sessions)).
- A fresh staging-only natural token was issued at `2026-12-05T20:19:12.938Z`, signed expiry `2026-12-05T21:19:12Z`. The confirming read-only request is scheduled for two minutes after signed expiry. It has not completed yet; no expiry/refresh-after-expiry pass is claimed.
- Latest app/backend suite: **299 passed, 0 failed, 3 skipped (302 total)**. Functions: **116 passed, 0 failed**. ESLint, both TypeScript checks, staging config check, staging web export and Stage 1 Android debug build passed. The Stage 1 build is up-to-date and does not include a freshly installed JS bundle. Production remains untouched and NO-GO; COD remains untouched and unapplied.
- Scoped local checkpoint `b87cbf1` (`fix(staging): route verified demo owners to admin`) contains only `App.tsx` and `tests/stagingDemoAuth.test.mjs`; it was not pushed. The remaining 127 modified/untracked entries were preserved, not included in that commit. `git diff --check` passed.

**Day 3 remains CONDITIONAL PASS. Day 4 is not eligible to begin until the longer-margin natural expiry result is reviewed, delivery protected UI is accepted on device, and the transient owner Edge Function error is understood.**

## Final verification evidence — December 6, 2026

### Natural access-token expiration

The confirmatory test ran against staging with a provider-issued JWT, `autoRefreshToken: false`, and the same original signed access token for the post-expiry REST and Auth calls. Signed `exp`: **2026-12-05T21:19:12.000Z**. The own-profile read before expiry at **21:19:12.995Z** returned HTTP 200 and one own row.

At **21:21:12.249Z** (+120.249 seconds), the original token’s PostgREST profile request returned **HTTP 401**; the response was not interpreted as a row collection, and the protected profile was not returned. At **21:21:13.383Z** (+121.383 seconds), Supabase Auth `getUser` returned **HTTP 403** for that same original token. Only after both checks did the script explicitly refresh; staging logs recorded HTTP 200 Auth token-endpoint responses at **21:21:13.626Z** and **21:21:14.140Z**. The script confirmed refresh succeeded and the newly refreshed session read its own profile at **21:21:14.324Z** (HTTP 200).

The earlier run’s signed expiry was **20:17:21.000Z**. The original token read one own-profile row at **20:17:51.208Z** (+30.208 seconds, HTTP 200), while Auth rejected it at **20:17:51.731Z** (+30.731 seconds, HTTP 403). Supabase documents possible server clock skew of tens of seconds; the docs provide no exact JWT expiration grace/tolerance. The +30 behavior is therefore compatible with documented clock-skew possibility but not conclusively attributed to it. The +120.249-second denial establishes that access did not continue beyond two minutes after signed expiry in this test.

Staging API gateway timing fields recorded `response.origin_time` of 963 ms for the expired REST 401, 212 ms for Auth 403, and 516 ms for the refreshed REST 200. Response `Date` and gateway proxy-latency fields were empty; no server clock offset can be calculated. No JWT or request body was logged. Official reference: [Supabase session guidance](https://supabase.com/docs/guides/auth/sessions).

### Delivery-agent device test

The physical `com.desi.app.stage1` app loaded the current staging Metro bundle and displayed the verified synthetic owner dashboard. A Truecaller missed-call overlay appeared; device input stopped immediately. The emulator foreground was Expo Go, not Stage 1. Delivery login, identity mapping, dashboard and logout were not tested. No security warning was bypassed. Temporary USB reverse mappings on 8081 and 8082 were removed; the pre-existing 8091 mapping remains.

### Owner non-2xx investigation

Staging Edge invocation logs recorded `/functions/v1/desii-razorpay` **HTTP 404**, 26 ms, at **2026-12-05T20:26:13.335Z**. The current staging function inventory contains only `desii-send-sms` v5 and `desii-widget-auth` v9; no Razorpay function runtime is deployed. A genuine synthetic owner session reproduced the read-only `ownerPaymentLedger` call returning HTTP 404 at **2026-12-06T09:43:42.154Z**. No order, payment, refund or database write occurred. This endpoint is used by the owner payment page; menu/order dashboard reads are direct authenticated PostgREST operations. The functional blocker is payment history/reconciliation/refunds being unavailable in staging until Day 5.

`src/backend/supabase/roleTransport.ts` now converts only the missing-function HTTP 404 into a clear “Razorpay payment service is not deployed for this environment” error; other failures still propagate. Three regression tests cover 404, other errors and successful data. This is explicit error handling, not a substitute for deployment or payment verification.

### Dependencies, backup and provenance

Fresh `npm audit` reports **16 moderate, 0 high, 0 critical, 0 low**. The affected package nodes and paths are in `DEPENDENCY_SECURITY_REPORT.md`; most are build/CLI dependency chains, while Expo/fingerprint bundle reachability is unproven. No force update was performed.

The physical backup CLI listed zero recoverable backups for both projects; PITR is recorded disabled on both, and no restore was attempted. A safe isolated-project restore rehearsal procedure is now in `ROLLBACK_GUIDE.md`. Current hosted metadata provides function versions and deployment digests, but no Git commit SHA. Staging/prod migration and function inventories are in `STAGING_PRODUCTION_DIFF.md`; production remains untouched and COD remains unapplied.

### Final tests and verdict

- App/backend: **302 passed, 0 failed, 3 skipped** (305 total; three opt-in production import snapshot skips).
- Functions: **116 passed, 0 failed**.
- ESLint, app and Functions TypeScript checks, staging config guard, staging web export, Stage 1 Gradle build, and `git diff --check`: passed.
- Hosted staging: earlier 55/55 role/RLS checks and 6/6 quote checks remain the evidence; this follow-up created zero orders and attempted zero payments.

**Day 3: CONDITIONAL PASS. Day 4: NOT ELIGIBLE. Production: NO-GO.** Delivery device acceptance, precise explanation/review of the +30-second skew window, recoverable backup and isolated restore evidence, 16 moderate advisory disposition, and deployed-source Git provenance remain open. No production mutation, deployment, COD operation, real order, payment or user notification occurred.
