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
