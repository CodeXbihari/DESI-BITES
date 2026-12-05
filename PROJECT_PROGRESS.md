# Project progress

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
