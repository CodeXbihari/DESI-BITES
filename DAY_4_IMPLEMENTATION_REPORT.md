# DESI-BITES Day 4 continuation report — December 6, 2026 (IST)

## Decision

**Day 4: CONDITIONAL PASS for the checks completed. Day 5 eligibility: NOT ELIGIBLE. Production: NO-GO.** This is not a release-readiness declaration. The task stayed on staging; no production requests, writes, deployments, COD migration operations, real orders, payment attempts, or notifications were made.

## Verified in this continuation

- App/backend suite: **329 tests total — 326 passed, 0 failed, 3 skipped**. The three skips remain opt-in hosted/import-snapshot cases; they are not counted as hosted passes. Functions suite: **116 passed, 0 failed**.
- Root TypeScript, Functions TypeScript, ESLint, and `npm run check:staging` passed. Staging guard identified `wfjsjsmbesykvvbcsqft`; it reports configuration valid, authentication verification false, production release approval false.
- Demo and non-demo staging web exports completed into `/tmp/desii-staging-demo-web` and `/tmp/desii-staging-non-demo-web`.
- Native Stage 1 build completed with `./gradlew :app:assembleStage1`; output is `android/app/build/outputs/apk/stage1/app-stage1.apk` (about 203 MB), package `com.desi.app.stage1`. This is a debuggable, locally debug-signed development APK, not a release artifact. The earlier `assembleStage1Debug` attempt used a nonexistent task name; the correct build type task succeeded.
- Android inspection found both the physical phone and `emulator-5554` authorized, with `com.desi.app.stage1` in foreground. The physical phone signed into the existing synthetic Customer 1 session and reached customer Profile/Home. Its native Home rendered actual fetched staging dishes, prices, promotion controls and cart UI. No menu items were hardcoded by the fix. The visible cart already contained one synthetic item; this run did not add it or create an order.
- The owner and delivery protected dashboards were previously verified on the Stage 1 emulator with server-verified role banners. Delivery showed no assigned orders; owner showed zero orders. No order or delivery mutation was attempted in those sessions.
- Fresh hosted staging quote checks: **6/6 passed** — published item quote, unavailable item rejection, duplicate-line rejection, delivery quote within radius with ₹200 minimum and ₹0 fee, below-minimum rejection, and outside-3-km rejection. **Orders created: 0; payments attempted: 0.**
- Existing hosted result artifact `docs/staging-demo-hosted-results.json` records **55/55 staging role/RLS checks passed** across six genuine synthetic Supabase sessions, with zero orders and no production mutation. These checks were not rerun in this continuation because the script also writes/deletes staging fixtures and makes a production rejection request, both outside this task's no-write/no-production-traffic scope.

## Routing and menu findings

The current worktree contains a fail-closed route resolver and regression coverage for delayed membership checks, customer fallback, owner/delivery role resolution, failed/timeout requests, stale responses, logout/account switching, restored sessions and multiple roles. App/backend tests pass. The owner and delivery route still depend on the server's access check for the same authenticated UID; authorization SQL/RLS was not loosened.

The native menu issue was a contract mismatch: the Supabase `shop_members` authorization row contains role/state/grant metadata only, while a shared full membership validator expected private display/contact fields. `membership.get` now validates the public authorization shape; private staff contact data remains separate. Home sections now fall back to actual fetched menu rows when curated IDs are absent in a smaller staging catalog. The physical Stage 1 Home screenshot and hosted catalog/quote responses confirm the staging menu now renders. Loading/error/timeout/cleanup/retry cases are covered by request lifecycle tests; a React component renderer is not installed, so full mounted-component UI-state tests were not claimed.

## Owner Edge Function error

The owner payment-ledger request maps to the staging `desii-razorpay` function. Prior sanitized staging logs and a genuine synthetic-owner request recorded HTTP **404** because that function is not deployed to staging. This explains the observed generic non-2xx banner. A targeted client error mapping and regression tests identify “service not deployed”; the dashboard itself rendered and owner authorization succeeded. Payment ledger, reconciliation and refunds remain unavailable. No attempt was made to deploy the payment function or invoke a live/test payment in this continuation.

## Checks that remain open

- The account-level authenticated screens were verified, but no order was created. Therefore persisted order history, kitchen transitions, delivery assignment/status, realtime tracking, duplicate order behavior and customer post-order tracking are **not verified**.
- Razorpay and notification dispatcher remain Day 5 work; the staging Razorpay function is absent. MSG91 Email OTP stays scheduled for Day 6.
- Device logout was not confirmed in this physical session. Hosted demo session refresh/logout checks are present in the existing 55-check result artifact; this report does not claim a physical logout pass.
- `npm audit` could not reach `registry.npmjs.org` (`ENOTFOUND`). The last available audit record shows 16 moderate, 0 high, 0 critical; this count was not freshly refreshed here. Offline audit supplied no advisory data.
- No new backup/PITR or restore verification was performed. Existing evidence says physical backups are unavailable and PITR is disabled for staging and production. No restore was performed.
- Deployed source Git SHA provenance remains unknown. Platform function versions do not establish source revisions.
- Full production authentication remains incomplete; staging demo auth is temporary and production-safe identity/MSG91 Email OTP is not accepted.

## MVP evidence percentage

For a transparent estimate, the Day 4 core workflow denominator is these 13 journeys: (1) staging customer sign-in, (2) native menu load, (3) cart add/remove, (4) checkout quote validation, (5) persisted order/history, (6) owner protected dashboard, (7) kitchen transition, (8) delivery protected dashboard, (9) delivery assignment/status, (10) realtime tracking, (11) payment, (12) notification dispatch, (13) identity mapping/RLS isolation. Six have current or existing genuine staging/device evidence (1, 2, 4, 6, 8, 13): **6/13 = 46% of this scoped workflow set verified**. This is not a percentage of all application code or a production-readiness score.

## Workspace and checkpoints

Current HEAD is `9fc4658`. The workspace already contains **159 changed/untracked paths** from earlier user work. The reviewed Day 4 code/docs overlap with those existing edits; no clean file-level boundary can be proven for separate commits. Nothing was reset, discarded, staged wholesale, or committed. The earlier checkpoint remains the last Git checkpoint; this continuation is documented but uncommitted.

## Next actions

1. Obtain a reviewed, reproducible clean-tree baseline before making separate commits or promotion artifacts.
2. Complete safe synthetic cart/profile UI interactions and order persistence only after explicit staging fixture scope is agreed; then verify owner kitchen and delivery assignment/status with those test records.
3. Keep Razorpay sandbox and notification setup on Day 5; no production traffic.
4. Keep MSG91 Email OTP on Day 6.
5. Close backup/PITR, restore rehearsal, security advisory refresh and artifact provenance before any production decision.

**No Day 5 implementation was started automatically.**

## Authoritative continuation — December 7, 2026 (Asia/Kolkata)

**Day 4 remains CONDITIONAL PASS; Day 5 is NOT ELIGIBLE; production is NO-GO.** This continuation made no hosted deployment, database write, order, payment, notification, production request, or COD operation.

- The native customer cart was previously in-memory only. It now has a versioned, UID-scoped AsyncStorage snapshot with strict decode bounds, malformed-data rejection, account-switch gating, and restore/loading UI. The saved item data remains a convenience snapshot; server quote data remains authoritative for order pricing. Four new cart persistence tests pass. This is implemented and locally tested, but not verified through an Android relaunch because the staging emulator could not resolve `wfjsjsmbesykvvbcsqft.supabase.co`.
- The Stage 1 bundle launched on `emulator-5554` and remained on the splash screen. Sanitized log output showed Android `UnknownHostException` for the staging Supabase hostname during Auth initialization. No API response or cart workflow was verified in this attempt. The emulator did not show a security warning.
- Current checks: app/backend **333 total: 330 passed, 0 failed, 3 skipped**; Functions **116 passed, 0 failed**; ESLint, app TypeScript, Functions TypeScript, staging config guard and `git diff --check` passed. Demo and non-demo staging web exports passed. `:app:assembleStage1` built successfully (476 actionable tasks; debug/development artifact only).
- The 6/6 hosted quote evidence and 55/55 role/RLS evidence remain the December 6 reports; they were not repeated. Day 4 workflow evidence therefore remains **6/13 = 46%**. The cart persistence addition does not count as the cart workflow until device add/change/remove/relaunch is observed against staging.
- Repeated read-only staging Supabase CLI inventory calls failed with `FunctionsListNetworkError: TransportError` and `SecretsListNetworkError: TransportError`. No function deployment or secret-presence verification was possible. `desii-razorpay` deployment remains unverified/previously absent; no staging payment was attempted.
- The notification source requires a Firebase service account for project `desi-bytes-dbc89` and processes rows from the global `ready_notification_deliveries` queue. This implementation contains no staging synthetic-user/device allowlist. It is not safe to deploy for this staging test scope until an isolated target/recipient restriction is established and verified. No push was sent.
- A fresh `npm audit` again failed because `registry.npmjs.org` could not resolve (`ENOTFOUND`). The only defensible advisory count remains the last available snapshot: **16 moderate, 0 high, 0 critical**, not freshly verified. Backup/PITR evidence and historical source revision uncertainty are unchanged: no physical backups/PITR shown, no restore performed, and deployed Git SHAs unknown.
- Workspace review after report updates found **170 `git status --short` entries**: 81 app/frontend, 29 tests, 29 documentation, 13 Supabase/database, 8 scripts/config, 3 Functions backend, 3 native/plugin, 3 other, and 1 cutover configuration entry. It includes earlier auth, schema, native, routing, test, and documentation work in addition to this cart change. The cart edits overlap earlier edits in shared AppContext/UI files, so no safe isolated commit boundary was proven. `.env.staging`, demo account file, and ignored Android directory remain ignored; their contents were not printed. No reset, discard, broad staging, or commit was performed.

The scoped Day 4 denominator remains the same 13 journeys defined above. For a separate overall-MVP estimate, the current `FEATURE_CHECKLIST.md` has **22 P0/P1 rows**. Counting only rows fully verified by current or retained evidence gives **5/22 = 23%** (app/functions TypeScript, web export, lint, complete automated suite, and hosted delivery radius/minimum/fee quote rules). This is a checklist completion ratio, not a code-completion estimate; partly verified product flows stay open.

## Authoritative continuation — 7 December 2026 (IST)

**Verdicts: Day 4 CONDITIONAL PASS; Day 5 NOT ELIGIBLE; production NO-GO.**

Network diagnosis distinguishes host and emulator behavior. Direct host DNS/TLS/API checks succeeded when run with the required host network permission; sandbox DNS failures were an execution boundary, while npm registry TLS reset was a separate failure. The Android emulator initially showed no default route/DNS properties and zero network throughput in its emulator status. A non-wiping cold restart using `-netspeed full -netdelay none -no-snapshot-load` restored application-level staging access: Stage 1 showed “Server verified” for the owner dashboard and fetched synthetic menu cards in customer UI. Low-level route/DNS counters remained inconsistent, so their underlying emulator network state is not conclusively explained.

Native cart behavior was observed: synthetic Dish 1 added at ₹60, quantity increased to 2 and estimated item total to ₹120, then decremented to zero and showed “Your cart is empty.” For persistence, the app process was force-stopped without clearing app storage and reopened through the Stage 1 development-client URL. Android presented a chooser between “Desi Bites” and “Desi Bites — Emulator”; interaction stopped rather than guessing. Thus cart add/change/remove are device-verified; restart restoration and customer-account isolation are not.

Latest local verification: app/backend 340 tests — 337 passed, 0 failed, 3 skipped; Functions 116 passed, 0 failed; lint, both TypeScript checks, staging configuration guard and `git diff --check` passed. The three existing app skips remain opt-in hosted/import-snapshot tests. No hosted mutation was made.

The staging Supabase function inventory showed active `desii-widget-auth` v9 and `desii-send-sms` v5 only. Razorpay and notification dispatch functions are absent. Required staging Razorpay secrets and separate Firebase staging credentials/allowlists are missing. Local Razorpay backend code has sandbox mode gating, server-calculated totals and signature/idempotency logic covered by unit tests, but hosted transactions/webhooks/refunds are untested. The notification dispatcher now has environment/project validation and requires both synthetic recipient UID and approved device-token hash allowlists; seven isolation regression tests pass. It was not deployed and no notifications were sent.

No approved staging order path was executed: no order was created. Kitchen transitions, delivery assignment/status, Realtime tracking, order history, and end-to-end lifecycle remain unverified. COD migration was not reviewed for execution, modified, or applied. No production endpoints, data, traffic or deployment were touched. Fresh dependency audit, PITR/backup confirmation, isolated restore, and historical source revision provenance remain open. The only isolated code checkpoint is `05cf38c Add staging notification isolation safeguards`; documentation and broad pre-existing changes remain uncommitted to avoid including unrelated work.

The Stage 1 Android build was rerun after report updates: `./gradlew --offline --no-daemon :app:assembleStage1` **BUILD SUCCESSFUL** (476 actionable tasks; 27 executed, 449 up-to-date). This confirms a staging development build only; it does not clear the Android relaunch chooser or establish release-signing readiness.

## Day 5 follow-through — 7 December 2026

Staging connectivity is now confirmed from the host (Auth health HTTP 200 in 956 ms), and read-only CLI/SQL inventories work. This does not establish emulator DNS internals or backend order/payment readiness. Staging has no `desii-razorpay`/notification dispatcher; notification readiness shows Cron/pg_net/secret/tokens/queue all absent. Native add, qty change and removal worked, but restart is unverified after Android showed a two-app chooser. See `DAY_5_IMPLEMENTATION_REPORT.md`; Day 4 remains CONDITIONAL PASS at 6/13 and P0/P1 5/22.

Fresh Day 5 quote follow-up: the staging quote suite passed 6/6 again; read-only staging aggregates are 0 orders, 0 payment intents and 0 webhook events. Demo and non-demo web exports both completed. These checks do not prove order creation or payment.
