# Project progress

## Official Day 2 closure — CONDITIONAL PASS

Closed on December 5, 2026 (Asia/Kolkata), at the user's direction. This closes the Day 2 phase; it does not certify production readiness. **Production status: NO-GO.**

| Verified result | Final evidence |
|---|---|
| App/backend tests | 276 passed, 0 failed, 3 skipped |
| Functions tests | 116 passed, 0 failed |
| ESLint | Passed |
| App and Functions TypeScript checks | Passed |
| Web export | Passed |
| Staging startup / Expo dotenv selection | Fixed and verified within the documented runtime scope |
| Android emulator | Entry screen verified on existing staging development client |
| Implementation checkpoint | 91debf8 |
| Dependency-risk checkpoint | 54d8784 |

The three skipped tests are opt-in production import-snapshot checks; they are not successful hosted workflow tests. Historical test fixtures retain the removed Firebase contracts and do not establish current hosted authentication success. No completed Day 2 work needs repeating unless later changes introduce regressions.

All unresolved issues carry forward. Hosted protected flows, payment and notification acceptance, physical-device acceptance, fresh release build/signing, identity ownership, dependency risks, deployment provenance, backup/restore and promotion readiness remain incomplete. Emulator entry-screen verification does not close these gates. Authentication/MSG91 implementation remains on Day 6; COD remains excluded. Production customer data must never be copied to staging. No force dependency updates, authentication/RLS bypass or production deployment without approval.

This closure is authoritative for current Day 2 status; intermediate counts and earlier plans below remain historical evidence.

Day 1: 2026-12-05 (Asia/Kolkata). Branch inspected: repair/supabase-verification-dec15. Repository already had extensive modified and untracked work; no clean release baseline is claimed.

## Verified today

- Read an inventory of 226 application/backend/SQL source files, excluding COD migration. Traced customer, owner and delivery entry points and supporting data/services. File inventory appears in PROJECT_AUDIT.md.
- Root TypeScript check passed; functions TypeScript check passed.
- Web export completed to /tmp/desii-day1-web. Main web chunk approximately 4.1 MB. This was the default development environment, not a verified production export.
- Broad root/backend Node suite: 265 tests, 252 passed, 10 failed, 3 skipped. Failures retained; no assertions weakened.
- Lint command failed because no lint script exists.
- SDK platform directories android-36.1 and android-37.0; build-tools 36.0.0 and 37.0.0 present. Registered Java: Temurin 17.0.21. Node: 26.13.0.
- ADB invocation failed to bind its listener (Operation not permitted). Device presence unknown.
- Expo web startup attempted on 8097; startup logged offline dependency validation and localhost HTTP probe failed. No rendered-app success claimed.

## Not verified

Hosted schema, deployed functions, current table counts, 122 menu preservation, three legacy identity mappings, provider secrets, SMTP delivery, actual login/logout, RLS with real sessions, payment/refund transaction, Cron, FCM receipt, navigation, Android compilation, install and physical-device flows.

## Day 1 changes

Created PROJECT_AUDIT.md, PROJECT_PROGRESS.md, 7_DAY_ROADMAP.md, BUG_TRACKER.md and FEATURE_CHECKLIST.md only. No application/authentication change, production deployment, database write, data deletion, migration application, secret installation or native regeneration performed today. No basic code fix was required to obtain a successful web export/typecheck; identified build/tooling changes are queued for review.

## Evidence artifacts

- /tmp/desii-day1-tests.log (test output; transient)
- /tmp/desii-day1-export.log and /tmp/desii-day1-web (web artifact; transient)
- /tmp/desii-day1-runtime.log (attempted runtime startup; transient)

## Next checkpoint

Resolve B01/B07/B10/B16 reproducibly; inventory hosted staging read-only; verify MSG91 domain/SMTP prerequisites. Login migration remains a separately approved later task. See Day 2 in 7_DAY_ROADMAP.md.

## Day 2 implementation checkpoint (December 5, 2026 session)

“Day 2” is the requested plan phase; actual session date is December 5 rather than the roadmap's projected December 6.

Completed and locally verified:

- Owner order-details history now pages by ascending status version (25 events/page, one lookahead row). The existing Load more history action receives an accurate `more` flag and can retrieve events after the old 100-event cap.
- Customer repository history loads all pages rather than silently truncating at 100 events. History remains scoped to one order through PostgREST/RLS; session identity is checked before and after every page. Denial/backend errors are propagated.
- Explicit `check:staging`, `start:staging` and `android:stage1` scripts select `.env.staging`, suppress Expo dotenv overrides, reject missing/wrong environment and private credential variable names, and use the actual `stage1` Gradle build type. Removed the launcher dependency on obsolete SMS Widget readiness JSON; authentication implementation and provider settings were not changed. Launching the UI is not proof of authentication readiness.
- Node test resolver handles Metro-style extensionless TS imports without modifying app authentication. Admin, staff and Realtime regression tests now execute and pass.

Verification:

- Focused core suite: 69 passed, zero failures (account/address UI/state, checkout/cart, owner/staff contracts, Realtime, local PostgreSQL identity baseline and new history paging).
- New launcher tests: 2 passed; invalid target rejected; selected staging file overrides inherited production values without printing keys.
- New history tests: 3 passed, including 137 events, empty/error cases, invalid cursor and mid-request session changes. Uses a controlled PostgREST boundary, not a hosted account.
- Broad suite before adding the two launcher tests: 271 tests, 261 passed, 7 failed, 3 skipped. Remaining failures are existing legacy Firebase module imports, production config and release-readiness assertions. No failing tests were removed/disabled to get a green report.
- App/functions typechecks passed; web export passed to /tmp/desii-day2-web. No Android build or live authenticated browser workflow executed.
- `npm run check:staging` passed; target is staging. It explicitly reports authenticationVerified=false.

Modified/new implementation files: package.json; scripts/with-environment.mjs; scripts/test-typescript-register.mjs; src/backend/supabase/orderHistory.ts; src/backend/supabase/repositories.ts; src/backend/supabase/roleTransport.ts; tests/orderHistoryPaging.test.mjs; tests/environmentLauncher.test.mjs. Tracking documents updated. Existing files already contained earlier uncommitted work; the Git checkpoint must be interpreted with that baseline in mind.

Not completed: all essential live workflows. B02/B03/B04/B05/B06/B08/B09/B10/B11/B15 still need work/evidence. B01 and B16 have verified configuration/command repairs, but server/device execution remains pending. B07 is partially repaired, not closed. B17 (history truncation) is locally fixed; hosted UI acceptance remains open.

Day 3 priorities: review the seven remaining regression failures without weakening release checks; establish hosted schema/provider inventory; separately authorize email identity/RLS/staff grant work and confirm MSG91 SMTP domain setup before real sign-in tests. Then prove a sandbox paid order reaches owner and assigned agent. Do not apply all pending migrations; COD exclusion persists.

## Day 2 closure pass — December 5, 2026

All seven reported test failures repaired without deleting tests or disabling assertions. Original historical Firebase transport/source assertions were retained in documented test-only 6da2b57 snapshots; these are not imported by the application and do not establish current auth success. A further stale Functions source assertion was repaired the same way. Current release guard assertions remain fail-closed.

Final root/backend suite: 279 total, 276 passed, zero failed, three skipped. Functions suite: 116 total, 116 passed, zero failed/skipped. Three skips are deliberate production snapshot integration checks in importReconciliation.remote.test.mjs requiring explicit remote opt-in; default tests must not contact production. App/Functions typechecks, ESLint and diff whitespace checks pass. Final web export result is recorded below.

Interactive staging verification uncovered Expo 58's virtual env merging the default .env even with EXPO_NO_DOTENV. Added Metro resolver override only for explicitly selected environments; regular development keeps default behavior. Non-secret served bundle inspection confirms config/explicitClientEnvironment.js is included and default dotenv override excluded. New tests cover both resolution modes. Extracted postgresInstant to remove the repository/history require cycle observed in Metro.

Safari loaded staging onboarding; dot navigation and Skip reached the email screen. Initial setup error was reproduced before the Metro correction. The later Safari refresh was interrupted by user activity, so no post-fix Safari protected-flow claim. Android emulator's installed com.desi.app.stage1 loaded the corrected Android bundle and displayed the entry screen without configuration error (screenshot /tmp/desii-day2-emulator.png). No OTP requested. USB physical phone remains unauthorized. This is existing development-client verification, not a rebuilt signed APK.

Hosted read-only evidence: staging has 1 shop, 0 menu items, 1 app account, 0 orders; production has 1 shop, 122 menu items, 4 app accounts, 2 orders. Staging has 40 public/private app tables with RLS, production 38, all enabled. Function deployments differ: staging only desii-send-sms v5 and desii-widget-auth v9; production desii-firebase-auth v8, desii-razorpay v7 and desii-notification-dispatch v7. No hosted source Git SHA was established. No deployment/data/schema/auth setting changed. See STAGING_PRODUCTION_DIFF.md and docs/day2-hosted-verification.json.

Release comparison and rollback procedure are documented. Production promotion remains blocked. Day 3 prioritizes reproducible source baseline, exact deployment provenance and approved staging catalog/payment/notification preparations. MSG91 Email OTP implementation stays Day 6; no auth change is made to force Day 2 acceptance.

Decision: CONDITIONAL PASS for local Day 2 engineering, incomplete hosted/physical-device acceptance and NO-GO for production. Remaining critical items are not complete.

Final build evidence: web export passed to /tmp/desii-day2-close-web. Offline Gradle :app:tasks succeeded using Android Studio JDK 25 and confirmed assembleStage1/installStage1. This does not certify a fresh APK build or release signing.

Final dependency gate: a fresh npm audit reported 41 affected package entries (14 moderate, 26 high, 1 critical), superseding the earlier install summary. Critical entry: websocket-driver; high entries span Expo/React Native/build tooling, Firebase tooling and ESLint dependencies. These are advisory package counts, not demonstrated exploit counts. Exploitability and shipped-vs-development reachability require review. No npm audit fix/force applied; automatic suggestions included incompatible Expo downgrades. B20 (P0 release risk) remains OPEN and belongs to Day 3 triage. See docs/day2-dependency-audit.json.

## Carry-forward schedule approved at Day 2 closure

Day 3: security advisory reachability and compatible fixes; preserve/review prior workspace; deployed revision provenance; promotion workflow; synthetic staging catalog; schema/migration/identity/RLS verification; delivery-agent SQL phone dependency; backend API/role isolation checks. See the executable checklist in 7_DAY_ROADMAP.md. No implementation is performed by this documentation closure.

Day 4: protected customer/owner/delivery workflows. Day 5: Razorpay sandbox and notifications. Day 6: MSG91 Email OTP. Day 7: final release verification. Existing authorized sessions may support earlier protected checks; if unavailable, record the blockage and rerun dependent acceptance after Day 6 without bypassing security or marking it complete.

## Day 3 implementation — December 5, 2026

Verdict: CONDITIONAL PASS for implemented local/staging changes; production NO-GO. No login/MSG91/provider/session issuance or production mutation occurred. Earlier user work remains preserved, not wholesale committed.

Completed: targeted patches cross-spawn 7.1.1, websocket-driver 0.8.3, ws 7.5.14 and tar 7.5.24; audit reduced from 26 high/1 critical to 1 high/0 critical (17 moderate remain). Six lockfile entries changed: the four targeted package families plus websocket-extensions and the nested ws patch. Full per-entry analysis is in DEPENDENCY_SECURITY_REPORT.md.

Applied only to wfjsjsmbesykvvbcsqft: 20261205000300_verified_staff_contact adds a private email contact column and verified mapped-email alternative for owner staff grants, retaining legacy phone compatibility and owner authorization. Recorded the version in the staging ledger. Existing identity/session helper remains unchanged; email-only login remains Day 6. Local tests cover verified/unverified target, customer/agent denial and cross-shop owner denial. Hosted email-only session/grant acceptance remains open.

Synthetic seed executed repeatedly without duplicates: staging now has 2 shops, 8 menu items, 5 application accounts and 0 orders. Added 4 fixture app identities/profiles, 2 memberships and 2 addresses. Existing staging shop/order flags unchanged; no production customer data, Auth users, passwords, verified contacts or sessions copied/fabricated. Fixture accounts are NOT sign-in accounts. Menu records were checked against frontend mapping validators, including valid local asset keys. Enabling controlled test orders and linking verified test sessions remain pending.

Hosted PostgreSQL role/claims tests passed own-address access, cross-customer denial, authorized owner team, cross-shop denial, blocked staff write and self-role assignment. Test fixture writes rolled back; existing confirmed identity used internally without outputting its contact/UID. Anonymous REST private-address query returned 401. These are database-role tests, NOT genuine JWT API-session tests. Full customer/owner/agent API/assigned-order/storage acceptance remains incomplete. Both projects have zero storage buckets.

Read-only metadata comparison covers table/RLS counts, columns, constraints, indexes, function signatures/hashes, triggers, policies, storage, migration versions and Edge Function versions. Production counts stayed 122 menu items, 4 app accounts, 2 orders, 1 shop. Staging/production payment and dispatcher deployments remain different. Deployed frontend/function Git SHAs still cannot be established from platform versions/local refs; release-manifest tooling now records future clean-tree artifact provenance and refuses dirty stamping. No hosting URL/deployment artifact was supplied. Existing source has no verified CI/CD release linkage.

Final verification: app/backend 288 tests, 285 pass, 0 fail, 3 unchanged opt-in production snapshot skips; Functions 116/116 pass. Nine added test cases explain the increase from Day 2's 392 combined passes to 401. ESLint, App/Functions TypeScript and web export passed. Staging configuration check passed. New production-target seed guard and dirty-release-artifact refusal tests pass. Export: /tmp/desii-day3-web. Source snapshot remains dirty; these results do not certify a clean checkout or native rebuild.

Incomplete: tar high risk, moderate triage, reproducible full baseline, past deployed revision mapping, genuine role sessions/complete hosted workflows, fresh APK/physical device, Day 5 payment/notification deployment and receipt tests, Day 6 email OTP. See RLS_VERIFICATION_REPORT.md, DEPLOYMENT_WORKFLOW.md, ENVIRONMENT_CONFIGURATION.md and ROLLBACK_GUIDE.md. COD remains untouched/unapplied.

Day 4: use existing authorized controlled sessions if available to verify menu/cart/address/order/history/kitchen/assignment/tracking and deny cross-account access. If none, retain the hosted blocker until Day 6. Do not fabricate verified users or disable RLS. Enable synthetic test-shop ordering only as an explicit staging-only business setting after reviewing the selected target. Day 5 payment/notification and Day 6 login schedules persist.

Additional compatibility evidence: scripts/verify-websocket-compatibility.mjs passed a loopback ws ↔ faye/websocket-driver echo using the patched websocket-extensions dependency. No provider/user connection was made.


## Day 3 final verification — December 5, 2026 (authoritative update)

**Day 3: CONDITIONAL PASS. Production: NO-GO. Ready for Day 4: NO, pending closure review and usable authorized staging sessions.** No production deployment, traffic change, authentication implementation change, SMS/email request, live payment, or COD operation was performed in this final batch. Historical observations above are retained; this section supersedes older counts and device status.

Verification: root/app/backend 286 passed, 0 failed, 3 skipped (289 total); Functions 116 passed, 0 failed. Total 402 passing tests. One additional tar archive compatibility test explains the increase from 401. ESLint, app/Functions TypeScript and web export passed. The three skips are opt-in production import-snapshot checks, not hosted acceptance successes. Clean staging source snapshot repeated both suites with the same results.

Audit: 0 critical, 0 high, 16 moderate entries, down from 0/1/17 at f7a44fa and 1/26 before Day 3. Moderate risks remain open; see DEPENDENCY_SECURITY_REPORT.md. tar 8.0.2 and terser 5.51.4 plus three nested gaxios 8.3.3 resolutions were verified without force upgrades or Expo/React Native major changes.

Fresh staging development APK built and installed on emulator and authorized USB phone; entry screens rendered. This is not release signing or protected workflow acceptance. Source snapshot a476f5246b642fdcf74263aef783761d94fd7ba8 captures existing earlier auth/native work unchanged and is staging-only, not production eligible. Main user work remains preserved and uncommitted separately.

Genuine JWT role checks remain blocked: user confirms no existing staging sessions. SQL role/claims tests and anonymous REST 401 checks passed but do not substitute for real authenticated customer/owner/agent API tests. Authentication stays on Day 6; payments/notifications on Day 5. See DAY_3_FINAL_REPORT.md, DEVICE_TEST_REPORT.md and PRODUCTION_DEPLOYMENT_REPORT.md.

## Temporary staging demo auth follow-up

Six Supabase email/password staging accounts now issue genuine provider sessions and map to synthetic app UIDs; 49 hosted API/RLS checks passed. Automated suite now totals 291 root plus 116 Functions passed (407 total), zero failures, three existing skips. Demo and non-demo web exports pass, and a non-demo bundle scan found no demo banner, email or password form. Production rejected a staging token with HTTP 401. One emulator customer reached profile and customer home. Physical protected screens and final rebuilt APK protected startup remain unaccepted. See STAGING_DEMO_REPORT.md. Production remains NO-GO; MSG91 remains Day 6.

## Day 3 continuation — final evidence, December 5, 2026

See DAY_3_CONTINUATION_REPORT.md and docs/day3-continuation-hosted-results.json. This update continues from checkpoint 9044eec; pre-existing workspace changes were preserved.

- Latest dependency evidence: 0 critical, 0 high, 16 moderate; remaining advisory reachability and compatible upstream fixes stay open.
- Latest staging/production metadata: 41/38 application tables, 22/19 migrations; staging 8 menu rows and 0 orders, production 122 menu rows and 2 orders. Deployed historical source SHAs remain unknown.
- The synthetic catalog seed is idempotent and applied. Only synthetic staging shop qa3-restaurant was enabled for order/delivery quote testing at 3 km, ₹200 minimum, ₹0 fee. The separate staging shop and production settings were not changed.
- Hosted staging quote checks passed 6/6; zero orders, payments, or notifications. Six demo roles each passed direct order-insert RLS denial. The expanded hosted run recorded 53 passed and 2 CLI-dependent checks blocked; a later retry stopped before checks on provider sign-in failure.
- App/backend suite 296 passed/0 failed/3 skipped; Functions 116/0. ESLint, both TypeScript checks, staging guard, and Stage 1 Android build passed. Web export result is in the continuation report.
- Natural JWT expiry remains pending. Owner/delivery screens were not visually accepted after an Android security warning appeared; it was not bypassed.

Day 3 is CONDITIONAL PASS. Production is NO-GO.
