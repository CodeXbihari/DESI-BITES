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
