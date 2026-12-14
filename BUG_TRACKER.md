# Bug tracker

## Authoritative status at official Day 2 closure

**Day 2 CLOSED: CONDITIONAL PASS. Production: NO-GO.** Verified checkpoints: 91debf8 and 54d8784. Earlier tables retain the original findings; the status and schedule below supersede intermediate progress notes. No unresolved issue is closed by this documentation update.

| Issues | Carry-forward status | Scheduled work |
|---|---|---|
| B01 | Local staging/Metro repair verified; protected acceptance remains separate | Day 4 dependent workflows |
| B07 | Local failure set closed: app/backend 276 pass, 0 fail, 3 remote skips; Functions 116 pass, 0 fail | Regression only when later changes warrant it |
| B10 | Lint complete; compatible toolchain/fresh build acceptance still open | Day 3 baseline; Day 7 release build |
| B16/B17 | Variant/task and local history fixes verified; fresh APK/hosted history acceptance still open | Day 4 history; Day 7 artifact |
| B20 | OPEN: 1 critical and 26 high advisory entries; reachability/fixes not verified | Day 3 D3-01; moderate entries retained |
| B19 | OPEN: earlier workspace/source revision/provenance gaps | Day 3 D3-02–04 |
| B18 | OPEN: staging menu empty; payment/dispatcher absent | Day 3 synthetic seed; Day 5 integrations |
| B02/B11/B15 | OPEN: schema/identity/role/ownership, integrity and rollback evidence incomplete | Day 3 inspection/isolation; Day 6 auth-dependent acceptance; Day 7 integrity/rollback |
| B04 | OPEN: delivery SQL requires Firebase phone data | Day 3 D3-07 repair; preserve login and user ownership |
| B03 | OPEN: email delivery/provider/session verification | Day 6 MSG91 Email OTP |
| B05/B08 | OPEN: payments and notifications lack hosted acceptance | Day 5 |
| B06/B09 | OPEN: release signing/device/navigation acceptance | Day 4 workflow checks; Day 7 final build/device verification |
| B12/B13/B14 | OPEN P2 improvements; not launch evidence | Day 4 only where they affect essential workflows; remaining improvements tracked beyond MVP |
| COD | Intentionally excluded, not inspected/applied | Separate authorization required; no automatic pending-migration execution |

No production customer data may be copied into staging, no forced dependency upgrades, no login/MSG91 implementation before Day 6, and no production deployment without approval. Full Day 3 acceptance checklist is in 7_DAY_ROADMAP.md.

Audit date: 2026-12-05 (Asia/Kolkata). Issues remain OPEN unless a scoped verification state is specified below. Confirmed source defects are distinguished from unverified integrations. No issue is closed by passing a compile check alone.

P0 blocks launch; P1 is essential functionality; P2 is an important improvement; P3 is future enhancement. Effort is engineering time, excluding external waiting. IDs are shared across the other documents.

| ID | Priority | Area | Evidence state | Finding / impact | Evidence | Completion criterion | Effort |
|---|---|---|---|---|---|---|---|
| B01 | P0 | Environment selection | Confirmed local configuration gap | Normal Expo startup loads .env.local/.env; neither contains the full Supabase configuration. .env.staging has required names but is not automatically selected. | src/services/supabaseAuthRuntime.ts; scripts/with-environment.mjs | Select staging explicitly; verify target, key and shop without printing values. | 2–4h |
| B02 | P0 | Identity/RLS cutover | Source mismatch; hosted state unverified | App expects verified Supabase email and desii_provision_identity; original policy helper accepts Firebase issuer and staging baseline requires verified phone. Email SQL is prepared separately; application on hosted projects is unverified. | src/services/supabaseAuthCore.ts; supabase/staging/20261204000100_supabase_auth_identity.sql; supabase/staging/20261205000100_supabase_email_auth_identity.sql | Day 2 review only after approval: establish exact hosted schema, verified legacy mappings and negative RLS tests. | 8–16h |
| B03 | P0 | Email delivery | External configuration unverified | MSG91 Widget credentials do not configure Supabase SMTP. Verified domain, SMTP credentials, sender and six-digit template require confirmation. | docs/msg91-email-otp-migration.md | Configure staging mail only in an approved later auth task; prove inbox delivery and session creation. | 4–8h plus DNS/provider wait |
| B04 | P0 | Delivery agent grants | Confirmed source contract mismatch | StaffManagementScreen promises email-verified agents; desii_edit_staff requires firebase_phone_accounts and raises if missing. Email provisioning does not create this phone record. | src/features/staff/StaffManagementScreen.tsx; supabase/migrations/20261201000100_desii_bites_owner_workflows.sql | Later approved identity work must authorize verified email identities and preserve contact data; test grant/revoke/reassignment with real roles. | 4–8h |
| B05 | P0 | Payments and confirmed orders | Implemented source; live sandbox unverified | Quote/payment/confirmation/refund paths exist, test-key enforcement and signature validation exist, but no new actual sandbox transaction or callback proof today. | supabase/functions/desii-razorpay/index.ts; src/services/customerOrders.ts | Verify sandbox secrets, exact target webhook, captured/failed/refund events, duplicate webhook and one-order-only behavior. | 8–12h |
| B06 | P0 | Release signing/build | Confirmed configuration blocker | Android release uses debug signing. EAS defines store AAB only. Production schema-ready gate is unset/unverified. APK and release build not verified. | android/app/build.gradle:115; eas.json; app.config.js | Configure release signing and internal APK profile after backend acceptance; verify installable artifact on device. | 4–8h |
| B07 | P1 | Regression suite | Failed | 265 tests reported: 252 passed, 10 failed, 3 skipped. Missing legacy modules, native Node extensionless import resolution, and stale release-gate assertions. | tests/adminBackend.test.mjs; tests/firebaseConfig.test.mjs; tests/nativeStaffApi.test.mjs; tests/staffApi.test.mjs; tests/supabaseRealtime.test.mjs; tests/productionConfig.test.mjs; tests/productionExportSecrets.test.mjs; tests/deploymentReadiness.test.mjs | Repair test boundaries and obsolete expectations without weakening acceptance checks; rerun full suite. | 4–8h |
| B08 | P1 | Notifications | Implementation present; delivery unverified | FCM registration/refresh and SQL queue/retry/dispatcher exist; scheduler deployment, dispatcher secret, FCM permissions and real foreground/background receipts unverified. | src/services/notifications.native.ts; supabase/functions/desii-notification-dispatch/index.ts; supabase/operations/install-notification-cron.sql | Inspect hosted Cron and queue, configure credentials securely, prove customer/owner/agent receipts and token invalidation. | 4–8h |
| B09 | P1 | Device/navigation | Partial implementation; device blocked | Mappls marker SDK and external navigation links exist; live map uses expo-maps/Google or Apple. No evidence of an embedded turn-by-turn/voice/reroute implementation. ADB daemon cannot bind in sandbox. | src/features/maps/DeliveryMap.android.tsx; src/features/maps/coordinates.ts; src/features/location/LocationMap.native.tsx | Verify licensed SDK, keys, location permissions and active-order tracking on real device; scope MVP to external navigation if accepted. | 6–10h |
| B10 | P1 | Development tooling | Confirmed gaps | No lint script/config. JDK 17 is registered; JDK 21 not present in java_home inventory. Node 26 may conflict with tooling supporting Node 20/22/24. | package.json; android/gradle/wrapper/gradle-wrapper.properties | Use compatible Node LTS and project-supported JDK after checking AGP; add minimal lint configuration later. | 2–4h |
| B11 | P1 | Contact/legacy ownership | Incomplete migration readiness | Old UIDs own orders/memberships; Supabase UUID is distinct. New email accounts do not collect separate contact phone. Automatic email-only matching would risk account takeover or duplicates. | supabase/operations/production_supabase_email_auth_identity.sql; src/services/supabaseAuthCore.ts | Inventory existing accounts privately; verify ownership and map without moving/deleting records. Decide whether contact phone is operationally required. | 4–8h |
| B12 | P2 | Preview/legacy UI | Confirmed competing paths | Older PaymentScreen says payments coming soon; main checkout uses RusticPaymentScreen. Admin preview uses local demo context separately from live AdminOwnerExperience. | src/screens/PaymentScreen.tsx; src/screens/CheckoutScreen.tsx; src/features/admin/AdminPreviewExperience.tsx | Label/archive unreachable demos after acceptance; keep them out of release routing. | 2–4h |
| B13 | P2 | Commercial presentation | Source placeholders | Profile shows DESI CLUB GOLD MEMBER without verified loyalty backend; promotional coupon UI coexists with Supabase adapter rejecting couponCode. | src/screens/ProfileScreen.tsx; src/components/CartModal.tsx; src/services/supabaseCustomerBackend.ts | Align visible promotions with supported pricing policy; avoid promising unsupported benefits. | 2–4h |
| B14 | P2 | Performance | Measured artifact size; no device profiling | Web main bundle is approximately 4.1 MB; menu images/static catalogs and multiple map/payment implementations add audit surface. No FPS, memory or query latency measurements. | /tmp/desii-day1-export.log; src/data; src/backend/supabase/repositories.ts | Profile real menu images, startup, pagination and Realtime scope; optimize measured bottlenecks. | 3–6h |
| B15 | P0 | Release evidence | Unverified hosted acceptance | Previously reported 122 menu items/three identities are historical claims; not counted in hosted projects today. Production backups, rollback restoration and ownership/RLS checks lack fresh evidence. | supabase/verify-import.sql; docs; supabase/tests | Read-only hosted inventory with authorized credentials; backup before approved changes; rehearse rollback in staging. | 4–8h |
| B16 | P1 | Android staging command | Confirmed command mismatch | npm android:stage1 asks for stage1Debug, but Gradle declares a buildType named stage1. No product flavor defining stage1Debug was found. | package.json:8; android/app/build.gradle | Use actual Gradle variant and verify task listing/build after environment setup. | 1–2h |

## Explicit exclusion

COD migration/functionality was excluded from review and changes. No migration was applied. Do not run a command that applies all pending migrations. Its compatibility cannot be signed off in this audit.

## Runtime visibility limit

No interactive browser/device button pass was completed. Button defects above are source-level mismatches, not claimed reproduced clicks. Every protected journey remains pending real-session verification.

## Day 2 updates

| ID | Current state | Evidence / remaining acceptance |
|---|---|---|
| B01 | Configuration repair verified locally; live startup pending | npm run check:staging passes; launcher tests 2/2. Use npm run start:staging. No hosted login claim. |
| B07 | Partially repaired | Admin/staff/Realtime tests run via Node resolver. Broad suite: 261 pass, 7 fail, 3 skip before two new launcher tests. Legacy imports and release assertions remain. |
| B16 | Command repaired; Android build pending | android:stage1 now uses isolated staging launcher and Gradle variant stage1. No APK built. |
| B17 (new, P1) | Local repository fix tested; hosted UI acceptance pending | History stopped at 100 and owner always reported more=false. Version-cursor paging now reaches 137 events without duplicates; rejects invalid cursor, access errors and session changes. 3 new tests pass. No migration needed. |

Authentication/MSG91 code, identity map, hosted authorization and COD were not changed in Day 2. B04 remains blocked by the explicitly deferred identity work. No production data written.

## Day 2 closure evidence

- B01: local selection defect fixed and tested, including Metro virtual dotenv override discovered in Safari. Entry screen works on emulator; protected auth remains deferred.
- B07: CLOSED for local baseline failure set. Root/backend 276 pass, zero fail, 3 documented remote skips; Functions 116 pass, zero fail. Historical fixtures explicitly preserve old tests, not current hosted auth certification.
- B10: lint setup CLOSED (ESLint + TS parser correctness rules). Node/JDK compatibility and fresh Android release build remain OPEN. Android Studio includes JDK 25; only JDK 17 is registered in java_home.
- B15: PARTIAL — read-only production 122 menu items verified; app account count is now 4, not the historical three. Ownership/backup/restore and record-level reconciliation remain unverified. No private record values read into reports.
- B18 (P0): staging menu empty and Razorpay/notification functions absent from hosted inventory. Requires approved isolated staging provisioning/deployment, no production data copy.
- B19 (P0): deployed frontend Git SHA/artifact not identified; function versions known but not Git SHAs. Prior uncommitted baseline prevents reproducible release. Preserve workspace; assemble a separately reviewed baseline.
- B02/B03/B04/B05/B06/B08/B09/B11 remain OPEN as applicable. Login/MSG91 deferred to Day 6; no RLS/auth bypass permitted.

Final dependency gate: a fresh npm audit reported 41 affected package entries (14 moderate, 26 high, 1 critical), superseding the earlier install summary. Critical entry: websocket-driver; high entries span Expo/React Native/build tooling, Firebase tooling and ESLint dependencies. These are advisory package counts, not demonstrated exploit counts. Exploitability and shipped-vs-development reachability require review. No npm audit fix/force applied; automatic suggestions included incompatible Expo downgrades. B20 (P0 release risk) remains OPEN and belongs to Day 3 triage. See docs/day2-dependency-audit.json.

## Day 3 verified delta

- Targeted dependency patches reduced audit to 0 critical / 1 high / 17 moderate. B20 remains OPEN for tar archive-extraction/build risk; no forced major upgrades.
- B18 catalog portion verified in staging: 8 synthetic menu items, 2 shops, 5 app accounts, 0 orders. No Auth users, verified contacts, passwords or tokens created. Payment/notification functions remain absent from staging (Day 5).
- B04 SQL portion applied/tested in staging as 20261205000300_verified_staff_contact. Trusted mapping + confirmed non-banned email may replace the legacy phone-record prerequisite for staff grant. Owner checks and legacy phone compatibility retained. Identity-helper/login implementation unchanged; genuine email-only session acceptance remains OPEN for Day 6.
- Hosted role/claims isolation and anonymous REST denial passed; genuine JWT API sessions and full protected workflow acceptance remain OPEN. RLS stayed enabled; no production writes.
- Local app/backend 285 pass, 0 fail, 3 unchanged remote skips; Functions 116 pass, 0 fail. Lint/typechecks/export passed; nine new cases added.
- B19 future provenance tooling implemented and dirty artifact stamping rejected; unknown historical deployed Git SHAs and full reproducible baseline remain OPEN. Earlier workspace changes preserved.
- Verdict: Day 3 CONDITIONAL PASS; production NO-GO. No production promotion or traffic change approved/performed. See the detailed Day 3 reports; unresolved gates are not complete.


## Day 3 final verification — December 5, 2026 (authoritative update)

| Priority | Issue | Current status / next acceptance |
|---|---|---|
| P0 | Critical/high dependency entries | Resolved in current audited lockfile: 0 critical, 0 high; archive regression and native build passed |
| P0 | Remaining dependency risks | OPEN: 16 moderate propagated/tool/build entries; compatible parent updates or explicit supported risk disposition required |
| P0 | Genuine role/API isolation | BLOCKED: no authorized staging sessions; SQL tests are supporting evidence only |
| P0 | Email client versus hosted phone identity | OPEN; earlier workspace changes preserved, no login implementation today; resolve Day 6 |
| P0 | Production source, backups and signing | OPEN: hosted Git revisions unknown, restore not rehearsed, production signing not accepted |
| P0 | Payment and notification acceptance | OPEN: staging functions/configuration and real sandbox/receipt tests Day 5 |
| P1 | Fresh staging Android entry | VERIFIED on emulator and phone; protected journeys, map/GPS/background behavior remain untested |
| P1 | Help entry action | Tap probe did not produce an observed Help screen on either device; not accepted; investigate during approved UI workflow scope |
| P1 | Ordering disabled in staging | VERIFIED false on both shops; unchanged until protected prerequisites pass |
| P1 | Staff identity SQL | 20261205000300 recorded in staging only; genuine-session and production compatibility remain gates |
| P2 | Deployed version provenance | OPEN: platform function versions known, historical source SHA cannot be established |

**Day 3: CONDITIONAL PASS. Production: NO-GO. Ready for Day 4: NO, pending closure review and usable authorized staging sessions.** No production deployment, traffic change, authentication implementation change, SMS/email request, live payment, or COD operation was performed in this final batch. Historical observations above are retained; this section supersedes older counts and device status.

Verification: root/app/backend 286 passed, 0 failed, 3 skipped (289 total); Functions 116 passed, 0 failed. Total 402 passing tests. One additional tar archive compatibility test explains the increase from 401. ESLint, app/Functions TypeScript and web export passed. The three skips are opt-in production import-snapshot checks, not hosted acceptance successes. Clean staging source snapshot repeated both suites with the same results.

Audit: 0 critical, 0 high, 16 moderate entries, down from 0/1/17 at f7a44fa and 1/26 before Day 3. Moderate risks remain open; see DEPENDENCY_SECURITY_REPORT.md. tar 8.0.2 and terser 5.51.4 plus three nested gaxios 8.3.3 resolutions were verified without force upgrades or Expo/React Native major changes.

Fresh staging development APK built and installed on emulator and authorized USB phone; entry screens rendered. This is not release signing or protected workflow acceptance. Source snapshot a476f5246b642fdcf74263aef783761d94fd7ba8 captures existing earlier auth/native work unchanged and is staging-only, not production eligible. Main user work remains preserved and uncommitted separately.

Genuine JWT role checks remain blocked: user confirms no existing staging sessions. SQL role/claims tests and anonymous REST 401 checks passed but do not substitute for real authenticated customer/owner/agent API tests. Authentication stays on Day 6; payments/notifications on Day 5. See DAY_3_FINAL_REPORT.md, DEVICE_TEST_REPORT.md and PRODUCTION_DEPLOYMENT_REPORT.md.

## Day 3 continuation status — December 5, 2026

Detailed evidence: DAY_3_CONTINUATION_REPORT.md.

- B20 dependency risk: critical/high reduced to 0/0; OPEN for 16 moderate entries and reachability/compatible parent updates.
- B18 catalog: synthetic staging seed is applied (8 menu rows); quote validation passed 6/6. Synthetic qa3-restaurant is enabled for controlled delivery testing; order/payment persistence is not verified.
- B02/B11/B15 identity and RLS: six genuine demo roles passed direct orders insert denial and 53 hosted checks passed. Two checks could not be refreshed without authenticated Supabase CLI access. Natural JWT expiry is pending; protected workflows remain OPEN.
- B04 staff identity: staging verified-email grant path exists; legacy Firebase mapping and production compatibility remain Day 6 acceptance work.
- B05/B08 payment and notifications: staging payment/dispatcher Functions absent; OPEN for Day 5.
- B06/B09 device/release: Stage 1 debug build passed; owner/delivery UI, physical acceptance, signing and navigation remain OPEN. Android warning was not bypassed.
- B19 provenance/promotion: deployed source SHAs unknown; no production promotion is eligible.

Day 3 verdict CONDITIONAL PASS; production NO-GO.

## Day 3 final re-verification — December 6, 2026

Supersedes the prior note that no authenticated staging sessions existed. Current evidence: `docs/day3-final-verification-2026-12-06.json`.

| Issue | Updated status |
|---|---|
| Six demo staging identities / role isolation | 55 hosted checks passed, 0 failed; all six direct order inserts denied; production rejects staging JWT (401). One expired synthetic agent allowlist was renewed seven days without role/shop changes. |
| Natural JWT expiry/refresh | OPEN: genuine token test is waiting for signed expiry; Auth endpoint rejection and post-refresh profile access remain unverified until it completes. |
| Android warning and protected staff UI | OPEN: debug-signed/debuggable Stage 1 APK and ADB verification are evidenced, but warning was not visible; exact cause and owner/delivery UI are not accepted. Do not bypass the warning. |
| Schema and seed | VERIFIED: staging 41 application tables, RLS 14/14, 8 synthetic menu rows; quote checks 6/6; 0 orders/payments/refunds/notifications. `desi-bites-staging` remains closed. |
| COD migration | EXCLUDED and pending on both projects; untouched and unapplied. |
| Dependency audit | OPEN: 0 critical, 0 high, 16 moderate. No force updates. |
| Backups and source provenance | OPEN: CLI lists no physical backups, PITR disabled, restore untested; historical staging/production Git revisions unknown. |
| Payments and notifications | OPEN for Day 5; staging Razorpay/dispatcher functions absent; no transaction or push receipt was tested. |

**Day 3 remains CONDITIONAL PASS while the natural expiry check and device acceptance are pending. Production remains NO-GO. Day 4 has not begun and is not eligible yet.**

## December 6 final device/expiry update

| Issue | Latest evidence | Status |
|---|---|---|
| Stage 1 owner route | Updated staging bundle opened owner dashboard on physical device only after server returned matching UID + owner role; zero-order dashboard rendered. | Verified for owner UI. |
| Delivery route | Phone switched to Snapchat during account switch; no delivery session/screen acceptance. | OPEN; needs user-controlled Stage 1 return. |
| Owner Edge Function banner | One “Edge Function returned a non-2xx status code” banner appeared and was dismissed; request source not established. | OPEN; investigate before Day 4 closure. |
| Natural JWT expiry | At exp + 30 s, Auth rejected token but PostgREST returned HTTP 200 with one own-profile row. A new genuine staging session will be checked at exp + 120 s. | OPEN; confirming probe pending. |
| Android security warning | Stage 1 opened and no warning appeared in this run; original warning wording/root cause remains unconfirmed. | OPEN for exact prior warning. |

The latest automated result is 299 app/backend passed, 0 failed, 3 skipped; 116 Functions tests passed. Day 3 remains CONDITIONAL PASS; production NO-GO; Day 4 is not eligible.

## December 6 final re-verification

| Issue | Evidence | Current status |
|---|---|---|
| JWT expiry grace | Original signed staging JWT was accepted by PostgREST at exp + 30.208 s (HTTP 200; one own profile row), then denied at exp + 120.249 s (HTTP 401; no rows). Auth rejected the expired token with HTTP 403. Explicit refresh succeeded; the new token read the owner’s own profile (HTTP 200). Supabase documents possible clock drift of tens of seconds but does not state an exact verifier grace. | No access after +120 s observed. Exact +30 s tolerance remains unexplained; preserve as a reviewed release limitation and do not weaken auth/RLS. |
| Delivery screen on Android | Physical Stage 1 owner screen rendered, then an unexpected Truecaller call overlay covered the app. Emulator foreground was Expo Go. No delivery login/dashboard taps were made. | OPEN; rerun only when Stage 1 is foregrounded without overlays. |
| Owner payment banner | Staging Edge invocation log recorded `/functions/v1/desii-razorpay` HTTP 404 (26 ms) at `2026-12-05T20:26:13.335Z`. A genuine synthetic owner’s read-only `ownerPaymentLedger` call reproduced HTTP 404 at `2026-12-06T09:43:42.154Z`. Staging has no `desii-razorpay` function deployment. | Generic error now maps to an explicit “service not deployed” message; regression tests added. Payment ledger/reconciliation/refunds remain unavailable in staging until Day 5 setup. |
| Dependency advisories | Fresh `npm audit`: 16 moderate; 0 high, 0 critical. Findings are chiefly transitive Expo and developer/CLI dependency chains; shipped-bundle reachability is not proven. | OPEN for compatible upstream fixes or documented risk decision; no force updates. |
| Backup and recovery | `supabase backups list` returned zero physical backups for staging and production; PITR is disabled on both. No restore was performed. | P0 release blocker; enable eligible recovery coverage and rehearse only into an isolated project. |
| Deployed source provenance | Current function versions/digests and migration inventories were retrieved, but Supabase metadata does not map them to a Git SHA. Historical staging/production commits remain unknown. | OPEN; do not promote until artifact/source provenance is recorded. |

After the targeted error-message tests and full verification, results are 302 app/backend passed, 0 failed, 3 skipped; 116 Functions passed; ESLint, app/Functions TypeScript, staging guard, staging web export and Stage 1 Android build passed. Day 3 remains CONDITIONAL PASS; Day 4 is NOT ELIGIBLE; production is NO-GO.


## Day 4 continuation — December 6, 2026 (IST)

- Routing race: current resolver remains fail-closed; dedicated routing tests and the complete 329-test root suite pass (326 pass, 0 fail, 3 skip). Protected owner/delivery dashboards were rendered on Stage 1 emulator with server-verified role labels.
- Native menu blank state: confirmed authorization-row/full-contact contract mismatch and absent curated item IDs for staging. Public membership validation and fetched-row fallback are implemented in the current dirty worktree; phone Stage 1 Home now renders fetched synthetic items.
- Owner payment non-2xx: staging `desii-razorpay` HTTP 404 because the function is absent. The client displays an explicit unavailable-service error with regression coverage. Payment/refund/reconcile remains OPEN for Day 5.
- Still OPEN: persisted order/history, kitchen changes, agent assignment/status, tracking, payment and notification delivery; physical logout acceptance; 16 moderate advisories (latest audit refresh blocked by DNS); no recoverable backup/PITR; unknown deployed Git SHAs.
- Verification: hosted staging quote checks 6/6, zero order/payment writes; existing hosted role/RLS record 55/55. See `DAY_4_IMPLEMENTATION_REPORT.md`.

## Day 4 continuation update — December 7, 2026

| ID | Priority | Current evidence | Status / next action |
|---|---|---|---|
| B05 | P0 | Stage 1 app could not resolve staging Supabase DNS; CLI function/secret inventory returned TransportError. No payment or order attempted. | OPEN: restore staging connectivity, verify function and sandbox secrets, then perform authorized sandbox-only tests. |
| B08 | P1 | Dispatcher source reads a global queue and targets Firebase project `desi-bytes-dbc89`; no synthetic-only UID/device filter found. | OPEN / deployment unsafe for staging test scope until isolation is implemented and verified. No push sent. |
| B15 | P0 | No backup/PITR evidence; no isolated restore. | OPEN: prepare and run isolated staging restore drill only. |
| B19 | P1 | Historical staging/production deployed source SHAs remain unknown. | OPEN: collect provider deployment records; future manifests require clean reviewed tree. |
| B20 | P0/P1 security | Fresh `npm audit` failed with `ENOTFOUND`; latest available snapshot remains 16 moderate, 0 high, 0 critical. | OPEN: retry when npm registry is reachable; do not force upgrade. |
| B21 | P0 | Android cart/checkout acceptance blocked by staging host DNS failure; no complete order lifecycle. | OPEN: restore emulator DNS, verify cart relaunch, then authorized non-order quote and role workflows. |

The cart persistence source gap is implemented and covered by four passing tests, but device acceptance remains open. No prior issue is closed by these updates.

## Verification update — 7 December 2026 (IST)

- **Open — Android relaunch target ambiguity:** after force-stopping Stage 1 without clearing data, the deep link opened Android's “Open with” chooser for two similarly named Desi Bites apps. The operator stopped; do not select until the correct Stage 1 package/handler is identified. Cart persistence across restart remains unverified.
- **Open — staging payment:** no active `desii-razorpay` function or required Razorpay staging secrets; no test payment run.
- **Open — staging notifications:** the local dispatcher now fails closed with staging Firebase/project and synthetic user/device allowlists, but staging Firebase project credentials and restriction secrets are absent; no deploy/send.
- **Open — registry/security refresh:** npm registry TLS reset prevented a fresh audit; 16 moderate / 0 high / 0 critical is the last snapshot, not current evidence.
- **Open — production recovery/provenance:** backup/PITR evidence and historical deployed Git SHA remain unavailable; no restore or production operation occurred.

Latest app/backend tests: 337 passed, 0 failed, 3 skipped; Functions: 116 passed, 0 failed.

## Day 5 verified blockers — 7 December 2026

- P0: Staging `desii-razorpay` and payment secrets are absent; no sandbox payment, webhook, refund or reconciliation has been tested.
- P0: No approved hosted order creation/lifecycle test has run. COD remains excluded/unapplied.
- P1: Staging notification readiness has no cron/http extensions, dispatcher key, device tokens, queued events or active worker. Dedicated staging Firebase app/service account are missing.
- P1: Stage 1 Android chooser between two Desi Bites app handlers prevents verifying cart restoration after restart.
- P1: Fresh audit reports 16 moderate advisories, 0 high, 0 critical (3 moderate with `--omit=dev`). No safe compatible targeted fix was established.
- P1: Backup/PITR and isolated restore remain unverified; historical deployed revision provenance unknown.

Fresh staging Auth health is HTTP 200; prior DNS failure is no longer reproduced from the host. See `DAY_5_BLOCKER_REGISTER.md`.
# Day 5 continuation findings — 8 December 2026 (IST)

- **P0 / Open — Stage 1 native startup crash:** standalone APK closes at launch. Native crash log identifies SIGSEGV during Fabric registration of `RNSFormSheetHostProps` from `react-native-screens`. Tried 4.31.0; same crash. Restored 4.30.1. This blocks all Android workflow checks. Next: reproduce against a minimal SDK 58 app with the exact dependency lock and file a focused compatibility fix after isolating RN/screens codegen.
- **P0 / Open — Razorpay Test Mode webhook and full lifecycle:** no dashboard configuration/delivery evidence; no captured sandbox payment, app order, refund, restaurant or delivery lifecycle.
- **P0 / Open — Owner membership UI discrepancy:** prior hosted membership RLS check passed, but owner Android UI error was not retested due startup crash. Keep backend RLS enabled; compare client request headers/session only after app launches.
- Metro warning diagnosis: the Stage 1 development client attempted to fetch the runtime from local HTTP (`127.0.0.1:8091`); ADB reverse existed. The standalone bundle avoids Metro but its native crash prevents launch. Do not bypass TLS warnings.

## Day 5 follow-up — authoritative status, 8 December 2026 (IST)

- **Resolved in staging — standalone native crash:** standalone native dependencies now follow the release fallback to match `RelWithDebInfo`; latest APK opens on emulator without observed SIGSEGV.
- **Resolved in staging — customer order mapper:** absent `orders.payment_method` caused paid orders to fail client validation because COD is excluded. Mapper now omits the optional method only when the column is absent; explicit invalid values still fail. Regression tests added.
- **Verified — owner protected route:** current owner sign-in displays server-verified access and loads order data. The previous membership error did not reproduce; its historical cause remains unknown.
- **Open P0 — pickup/final delivery:** agent sees the assigned paid order and accepts it. Pickup/out-for-delivery/delivered remain unverified.
- **Open P0 — Razorpay webhook:** sanitized staging request logs show malformed URL with an encoded `Copy webhook URL` suffix and 401 responses; correct dashboard endpoint and verify signed delivery.
- **Open P0 — payment cases:** Test Mode success/order persistence verified; failed/cancelled/duplicate/refund and reconciliation paths are not. No real funds involved.

## Final verification continuation — 8 December 2026 (IST)

- **Webhook saved URL — RESOLVED in Test Mode configuration:** dashboard now displays exact staging URL and expected event list; no edit required. The earlier “Copy webhook URL” suffix report is not reflected in the current URL field.
- **Webhook URL 401 — RESOLVED (URL); signed delivery OPEN P0:** prior malformed path with encoded copy-button suffix failed the exact `/webhook` route match and fell through to Bearer-protected app auth, producing 401. Current Test Mode URL is exact. Invalid HMAC at the correct route also returns expected 401. Valid Razorpay event/replay and signing-secret match remain unverified.
- **Payment exception coverage — OPEN P0:** no new failed/cancelled/refund/reconciliation/retry scenario ran. Existing successful ₹200 flow remains prior evidence.
- **Realtime/GPS/FCM — OPEN P1:** automated contract tests pass, but hosted concurrent Realtime, device GPS/map, and push delivery remain unverified.
- **Android crash — RESOLVED for emulator process launch:** new staging standalone build installs and stays foreground/alive without observed fatal log; UI acceptance and physical device remain unverified.
# Day 5 blocker update — 2026-12-08

- **Open / release blocker:** genuine signed Razorpay webhook replay and resulting staging database mutation have not been demonstrated. Browser automation host was unavailable; function secret values cannot be read back. No claim that configured Razorpay secret matches the Test Mode dashboard secret.
- **Open:** no authenticated provider checkout/reliability/refund test; `DESII_WEB_ORIGIN` absent.
- **Open:** physical-device test unavailable; only emulator attached. Existing ₹200 cart left untouched.
- **No fix required from evidence gathered:** staging function remains active v2; local signature/order lookup tests pass 6/6. Do not treat these unit tests as hosted integration coverage.
# 9 December release-gate findings

- **P0 open — webhook acceptance/replay:** Test Mode configuration is correct, but no valid event delivery was observed. The staging event table is empty; secret equality and duplicate processing are unverified.
- **P0 open — payment reliability:** no new failure/cancel/refund/reconciliation tests; do not use the existing ₹200 payment again.
- **P1 open — browser checkout:** staging origin missing.
- **P1 open — Android acceptance:** current USB target unauthorized; build success is not device acceptance.
- **Audit caveat:** latest `npm audit` failed at registry DNS (`ENOTFOUND`). Prior 16 moderate, 0 high/critical is not a fresh audit.
- No application code fix was warranted by the checks completed. No hosted write or deployment occurred.

9 Dec recheck: ADB device inventory confirms `unauthorized`; exact staging origin is still not established; browser-control and staging API DNS/transport are unavailable in this run. npm audit cannot refresh because registry DNS fails. Automated tests/builds passed; no defect was changed or hidden.

Worktree risk note: `.supabase-cutover/` is an untracked 4,737-file snapshot excluding its nested `node_modules`, with an ignored `.env` and Firebase client configs. A key-name scan found no server-secret assignments in that `.env`; no dedicated secret scanner/history scan was available. Keep it excluded from release candidates. Day 6 auth sources and a production auth SQL draft remain unexecuted.

### Final blocker follow-up — 9 December 2026

- **Open — staging demo Auth:** user reports sign-in failed. Root cause for poor diagnostics confirmed in `src/staging/demoLoginEntry.tsx`: every Supabase Auth error was converted to the same generic text. Added fixed, non-sensitive error categories and regression tests (3 passed). The actual provider error is unknown because workstation DNS fails before HTTP; do not infer that the password is definitely wrong.
- **Open — Android role acceptance:** device is now ADB-authorized and staging picker was previously shown, but the current foreground app is WhatsApp. No more device interactions until the user returns the phone to Stage 1. Latest error-mapper change is not on installed APK.
- **Open — payment/webhook:** read-only Test Mode config and URL/events confirmed; no signed delivery, ledger write, idempotency, payment or refund evidence. Local fixture tests are not hosted verification.
- Production remains NO-GO; no staging/production traffic changes.

The diagnostic UI change is included in a successful staging APK build, but not installed. Full app suite 354/0/3, lint and typecheck pass. Do not close the underlying staging sign-in issue until a new authenticated attempt returns a classified cause.

### Staging demo auth follow-up — 9 December 2026

The prior generic message is fixed in the latest installed APK. ADB-authorized Stage 1 app was reinstalled in place with data preserved. Android secure-browser health check reached Supabase Auth and received its expected missing-apikey JSON; app bundle contains matching staging URL and publishable key. Network DNS/TLS and absent client key are ruled out. The actual sign-in cause remains open until one attempt on this APK yields the new safe category; do not assume invalid password or reset credentials.
