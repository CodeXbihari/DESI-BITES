# Release tracker

Observation date: December 5, 2026. Decision: CONDITIONAL PASS for local Day 2 engineering; NO-GO for production release and incomplete hosted/device acceptance. Critical unresolved items remain open.

| Gate | Evidence | Result |
|---|---|---|
| Root/backend automated suite | 279 tests: 276 pass, zero fail, 3 explicitly opt-in remote skips | PASS locally |
| Functions suite | 116 tests: 116 pass, zero fail, zero skip | PASS locally |
| Lint | npm run lint, ESLint + TypeScript parser with correctness rules; not a full security analyzer | PASS |
| Typechecks | App and Functions passed | PASS |
| Web export | Final export result recorded in PROJECT_PROGRESS.md | See progress |
| Staging selection | Metro dev dotenv bug fixed; explicit bundle module verified; default .env override excluded | PASS locally |
| Interactive browser | Safari onboarding navigation/Skip reached login; pre-fix configuration error reproduced; post-fix bundle checked | PARTIAL (post-fix Safari interaction interrupted by user activity) |
| Android | Existing com.desi.app.stage1 loads corrected staging Metro bundle on emulator; screenshot inspected | PASS entry-screen smoke only |
| Physical phone | ADB reports USB device unauthorized | BLOCKED |
| Hosted schema separation | Both targets explicitly queried; all 78 counted tables across projects have RLS enabled | PASS read-only metadata |
| Hosted core transactions | Staging has zero menu items; payment/dispatcher functions absent; no authorized email session | BLOCKED |
| Production revision/rollback artifact | Deployed frontend/function Git SHAs unavailable | BLOCKED |
| Login/MSG91 | No implementation/provider changes; scheduled Day 6 | DEFERRED, remains critical |
| Production deployment | No deployment or traffic change performed | NOT APPROVED |

## Seven failure root causes and repairs

- firebaseConfig suite imported removed app module: original config assertions preserved against 6da2b57 historical fixture. Synthetic public config makes initialization deterministic without a real Firebase account or message.
- nativeStaffApi suite imported removed callable module: original authorization/envelope/identity-change assertions preserved against historical fixture outside app runtime. This does not certify Supabase hosted behavior.
- Three productionConfig tests expected old error text and omitted required Supabase release config: provide valid synthetic public config and assert the current identity/RLS gate still rejects release. Earlier Maps/native-project guard assertions remain.
- productionExportSecrets exposed a genuine export gap: production config now strips demo credential variables and rejects demo mode even when only NODE_ENV marks the export. Test asserts rejection without switching authentication providers.
- deploymentReadiness used an obsolete source-string check and expected the removed Firebase bridge to remain: it now detects the current schema gate and still blocks on development-only selector, missing acceptance and debug signing. Assertions explicitly retain production NO-GO.
- Additional Functions source assertion described the historical phone flow; all original assertions retained using 6da2b57 source snapshots. No app auth file was restored or edited.

## Three skips

All are in tests/importReconciliation.remote.test.mjs, gated by DESII_READONLY_REMOTE_TESTS=1. They assume a specific production import snapshot and approved shop mismatch. They are intentionally not run in the default local suite, do not represent staging success, and must not be enabled against the wrong project. Read-only aggregate metadata/count checks were executed independently; they do not replace snapshot reconciliation. No new skip was introduced.

## Workspace/checkpoint review

6da2b57 contains 13 files but relies on earlier uncommitted Supabase/Auth/platform changes and untracked config/services/tests. A fresh checkout of that checkpoint is not claimed reproducible. Earlier work includes removed native Firebase modules/bootstrap, email UI/service cutover, native adapters/notifications, Functions auth code, staging SQL and CLI scripts. These remain user changes; no reset/discard occurred.

No unmerged index entries or conflict files found. Existing staged set was empty before this pass. Day 2 fixes are checkpointed selectively; app.config.js uses only the reviewed safety hunk in the index to avoid sweeping prior native/auth config changes into the checkpoint. Lockfile changes include installed lint tooling plus earlier dependency drift: this requires full baseline review before a release. Local Git checkpoint is not a production artifact or deployed revision.

## Promotion eligibility

See STAGING_PRODUCTION_DIFF.md. Local candidate fixes need a reproducible baseline, hosted staging acceptance and explicit production approval. No unverified change is deployed.

Final build evidence: web export passed to /tmp/desii-day2-close-web. Offline Gradle :app:tasks succeeded using Android Studio JDK 25 and confirmed assembleStage1/installStage1. This does not certify a fresh APK build or release signing.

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

**Day 3: CONDITIONAL PASS. Production: NO-GO. Ready for Day 4: NO, pending closure review and usable authorized staging sessions.** No production deployment, traffic change, authentication implementation change, SMS/email request, live payment, or COD operation was performed in this final batch. Historical observations above are retained; this section supersedes older counts and device status.

Verification: root/app/backend 286 passed, 0 failed, 3 skipped (289 total); Functions 116 passed, 0 failed. Total 402 passing tests. One additional tar archive compatibility test explains the increase from 401. ESLint, app/Functions TypeScript and web export passed. The three skips are opt-in production import-snapshot checks, not hosted acceptance successes. Clean staging source snapshot repeated both suites with the same results.

Audit: 0 critical, 0 high, 16 moderate entries, down from 0/1/17 at f7a44fa and 1/26 before Day 3. Moderate risks remain open; see DEPENDENCY_SECURITY_REPORT.md. tar 8.0.2 and terser 5.51.4 plus three nested gaxios 8.3.3 resolutions were verified without force upgrades or Expo/React Native major changes.

Fresh staging development APK built and installed on emulator and authorized USB phone; entry screens rendered. This is not release signing or protected workflow acceptance. Source snapshot a476f5246b642fdcf74263aef783761d94fd7ba8 captures existing earlier auth/native work unchanged and is staging-only, not production eligible. Main user work remains preserved and uncommitted separately.

Genuine JWT role checks remain blocked: user confirms no existing staging sessions. SQL role/claims tests and anonymous REST 401 checks passed but do not substitute for real authenticated customer/owner/agent API tests. Authentication stays on Day 6; payments/notifications on Day 5. See DAY_3_FINAL_REPORT.md, DEVICE_TEST_REPORT.md and PRODUCTION_DEPLOYMENT_REPORT.md.


## Day 3 final verification — December 5, 2026 (authoritative update)

| Change | Git commit | Local status | Staging status | Staging test evidence | Production status | Production eligibility |
|---|---|---|---|---|---|---|
| Day 1 audit / original core checkpoint | 6da2b57 | Preserved history | Not a hosted deploy | Historical audit baseline | No proven artifact mapping | Documentation only |
| Day 2 core history/forms/error repairs | 6da2b57 / 91debf8 | Committed | Captured current development snapshot | Unit coverage; protected acceptance blocked | Source unknown | Blocked complete dependency set |
| Day 2 launcher, lint, fixtures, export guards | 91debf8 | Committed | Development launcher/build exercised | Suites, export, entry screens | No verified promotion | Blocked release gates |
| Day 2 security checkpoint | 54d8784 | Committed; later fixes supersede lock | Current dependency install used | Regression evidence | Deployed lock unknown | Blocked remaining risks |
| Day 3 security/schema/seed/tooling | f7a44fa | Committed | Seed and staff SQL staging only | SQL, counts, isolation guard tests | No new deployment | Blocked genuine API acceptance |
| Final tar/terser/gaxios fixes and manifest tooling | Final Day 3 checkpoint (see Git log) | Reviewed change set | Snapshot dependency/build evidence | 402 passing tests, native build | Not deployed | Not eligible as full release yet |
| Staff contact migration 20261205000300 | f7a44fa | Reviewed | Recorded in staging | SQL denial/allow tests; JWT test blocked | Not recorded | Blocked auth mapping compatibility |
| Safe catalog seed | f7a44fa | Production-ref guard tested | 2 shops / 8 items / 4 new fixture app accounts | Counts and zero orphans | Never deployed | Staging-only, prohibited promotion |
| Earlier email auth, native and app edits | Earlier uncommitted user work | Preserved separately | Captured unchanged at a476f524 | Entry only; no OTP/session acceptance | No new promotion | Excluded; Day 6 dependency |
| Reviewed-source staging development APK | a476f5246b642fdcf74263aef783761d94fd7ba8 | Isolated staging snapshot | Installed emulator + phone | Build/startup + repeated suites | No production artifact | Staging-only debug build |
| Existing Edge Functions | Git SHA unknown | Local source differs | v5/v9 inventory only | No current protected acceptance | v8/v7/v7 active | No unnecessary redeployment |

No newly deployed production changes. No independently eligible runtime promotion bypasses the complete release gates. A clean staging snapshot is available; a clean production-eligible app baseline remains blocked by earlier unfinished auth work. See manifests and final report.

## Day 3 continuation release decision — December 5, 2026

PRODUCTION: NO-GO. This continuation performed no production deployment, traffic change, migration or credential update.

- App/backend tests: 299 total, 296 passed, 0 failed, 3 documented remote skips.
- Functions tests: 116 passed, 0 failed. ESLint, app and Functions TypeScript passed.
- Staging configuration guard passed. Stage 1 Android debug build succeeded; it is not release-signed.
- Hosted staging recorded 53 passed checks, including six direct-order RLS denials. Two probes need signed-in Supabase CLI access; the latest retry stopped before checks on provider sign-in failure.
- Six synthetic quote checks passed; no order was persisted and no payment was attempted.
- Natural JWT expiry and owner/delivery protected UI remain unverified. The Android warning was not bypassed.
- Audit: 0 critical, 0 high, 16 moderate. Deployed Git revisions are unknown; staging has no payment/notification dispatcher deployment.

Day 4 may proceed with safe protected catalog/cart/quote and shop workflows using existing test identities. Paid orders and notifications remain Day 5 work; MSG91 Email OTP remains Day 6.

## Re-verification — December 6, 2026 (supersedes the prior Day 4 eligibility line)

The staging CLI is authenticated. Fresh role verification completed **55/55** checks; production rejected a genuine staging JWT with HTTP 401. Six quote checks passed, with no orders, payment attempts or notifications. `agent2`'s expired synthetic allowlist was renewed until December 12 UTC; no role or shop setting was changed. Current source/file history remains dirty outside this scoped report.

Natural JWT expiry is still running, and the physical Android warning/owner-delivery screen check remains unaccepted. Backup listing shows no physical backups and PITR is disabled for both projects; no restore was rehearsed. Historical deployed source commits are unknown. The current Stage 1 APK is a debug-signed/debuggable artifact, not a release artifact. Audit remains 0 critical / 0 high / 16 moderate. Production remains NO-GO; **do not start Day 4 until Day 3 closure is reviewed and the remaining acceptance blockers are resolved**. Full evidence: `docs/day3-final-verification-2026-12-06.json`.

### Device and JWT follow-up — December 6

On the current staging Metro bundle, the physical Stage 1 app rendered the synthetic owner dashboard after backend membership verification. The dashboard showed “Server verified” and zero orders; no write was made. Delivery UI remains untested because the foreground changed to Snapchat. A single Edge Function non-2xx banner was observed in the owner screen; its trigger is unknown and remains a blocker. The natural expiry check at +30 seconds showed Auth rejection but one PostgREST own-profile row; a new genuine token probe waits to +120 seconds to account for the documented tens-of-seconds clock-skew risk. The confirmatory result is pending. Latest test results: 299 app/backend pass, 3 skips; 116 Functions pass; lint, both typechecks, staging guard, web export and Stage 1 build pass. Production NO-GO; Day 4 ineligible.

### Final verification — December 6, 2026

- The original staging JWT was denied after +120.249 seconds (PostgREST 401, zero protected rows; Auth 403); refresh afterward worked. The earlier +30.208-second request returned one own-profile row (HTTP 200). Supabase documents possible clock drift of tens of seconds without an exact verifier allowance. No post-expiry data was returned at +120 s.
- Physical Stage 1 owner UI rendered, but delivery-role interaction stopped when an unexpected Truecaller overlay appeared. The emulator foreground was Expo Go. Delivery-device acceptance remains open.
- Owner payment service failure reproduced as staging `desii-razorpay` HTTP 404, because that Edge Function is absent in staging. A specific service-not-deployed error and regression coverage are in place; staging payment ledger/refund/reconciliation remain unavailable pending Day 5 integration.
- Fresh audit: 16 moderate, 0 high, 0 critical. Physical backup list empty and PITR disabled on both projects; no restore test. Deployed source Git SHAs remain unknown.
- Final checks: 302 app/backend passed, 0 failed, 3 skipped; 116 Functions passed; ESLint, both TypeScript checks, staging guard, staging web export and Stage 1 Gradle build passed.

**Verdicts:** Day 3 CONDITIONAL PASS; Day 4 NOT ELIGIBLE; production NO-GO. The expiry +120 test passed, but device delivery acceptance, precise short-skew explanation, restore rehearsal, advisory disposition and deployment provenance remain release gates. No production change, order, payment, or COD operation occurred.


## Day 4 continuation decision — December 6, 2026 (IST)

Day 4 **CONDITIONAL PASS** for routing, staging menu load, protected dashboards, quotes and static/build verification only. Stage 1 debug APK exists at `android/app/build/outputs/apk/stage1/app-stage1.apk`; it is not a signed release. Order persistence, kitchen/delivery transitions, payment, notification, physical logout, restore/PITR and current audit refresh remain unverified. Current tests: root 326 pass/0 fail/3 skip; Functions 116 pass/0 fail. Day 5 **NOT ELIGIBLE** pending closure of ordering/delivery acceptance and scoped fixtures. Production **NO-GO**. No Day 5 work or production promotion began.

## Day 4 continuation — December 7, 2026

- Source checkpoint: local HEAD remains `9fc4658`; the worktree contains broad earlier edits and new cart/docs changes. No commit created because changes are interleaved in shared files and `.git` is read-only in this execution context; no files were reset/discarded.
- Local verification: 330 app/backend passed, 0 failed, 3 skipped; 116 Functions passed, 0 failed; ESLint, app/Functions TypeScript, staging env guard, both web exports, Stage 1 debug build and `git diff --check` passed.
- Deployment: none. Supabase CLI staging function/secret listing returned TransportError. No staging secrets were inspected or exposed.
- Artifact: Stage 1 debug/development build only. No release signing. No production manifest, promotion or deployment.
- Current verdict: Day 4 CONDITIONAL PASS; Day 5 NOT ELIGIBLE; production NO-GO.

## Release status update — 7 December 2026 (IST)

- Production gate: **NO-GO**; no production endpoint or data was changed.
- Day 4: **CONDITIONAL PASS**; Day 5: **NOT ELIGIBLE**.
- Local test evidence: app/backend 337 passed, 0 failed, 3 skipped; Functions 116 passed, 0 failed; lint, app/Functions TypeScript, staging config guard and diff check passed.
- Native staging cart add/change/remove verified. Relaunch chooser prevents a persistence claim. Payment, notifications and complete ordering remain unverified.
- Isolated local code checkpoint: `05cf38c`; larger workspace/docs changes remain uncommitted and preserved.
- Remaining release gates: production auth completion, staging payment/FCM validation, full order lifecycle, current dependency audit, backup/PITR and restore evidence, and source revision provenance.

Latest device build check: Stage 1 offline Gradle build passed (476 actionable tasks). It is not a production-signed APK and does not change the NO-GO release decision.

## Day 5 release gate — 7 December 2026

No candidate promoted. The notification isolation checkpoint remains local-only. Stage 1 build passes but is development/debug signed. Payments/notifications/order lifecycle remain unverified in staging; audit is 16 moderate, zero high/critical; backups/PITR and historical source provenance remain unknown. Day 5 CONDITIONAL PASS, Day 6 implementation not eligible, production NO-GO.

Fresh staging quote checks passed 6/6; aggregate staging orders/payment intents/webhook events are all zero. Demo and non-demo web export checks passed. This remains non-transactional verification; no full order/payment release gate is closed.

## Day 5 verification update — 7 December 2026 (IST)

- Staging-only `desii-razorpay` v2 deployed from `eed9dc1`; Supabase remote bundling and hosted auth/origin/signature probes passed. Function resource ID `4dc430c7-a75b-40c0-80ca-cbe9bd8e7316`, bundle SHA `f5bdec1029c6b62729be1c893975d85d942f83068bb92f6f70fc0037fe3aefb5`, deployed `2026-12-07T15:08:23.300Z` UTC.
- Current automated: 342 app/backend passed, 3 skipped; 116 Functions passed; lint, both TypeScript checks, staging guard, demo/non-demo web exports and Stage 1 assemble passed.
- Synthetic customer identity and hosted quote checks passed, but no payment provider call, sandbox checkout, order creation, webhook from Razorpay, refund or order lifecycle was performed. `DESII_WEB_ORIGIN` and Test Mode dashboard webhook configuration remain open; prior test credential rotation is unconfirmed.
- Notification function and FCM credentials remain absent; the readiness query shows no devices, queued work, Cron or pg_net. No notification was sent.

Day 5: CONDITIONAL PASS. Day 6: NOT ELIGIBLE. Production: NO-GO. No candidate was promoted.

## Release gate update — 8 December 2026 (IST)

- Standalone staging APK build passed and bundle/manifest inspection passed; emulator start **failed** with native Fabric/`react-native-screens` SIGSEGV. Android customer checkout, owner UI, delivery UI and payment remain unverified.
- Latest local checks: 345 app/backend passed, 0 failed, 3 skipped; 116 Functions passed, 0 failed; ESLint, both TypeScript checks, staging environment guard and standalone build passed.
- No payment was initiated on device. Provider capture, signed webhook delivery, refund, reconciliation and application order lifecycle remain unverified. Razorpay Test Mode webhook dashboard setup still requires confirmation; browser origin remains unset.
- No candidate promoted; staging and production remain isolated. Day 4 closure BLOCKED; Day 5 CONDITIONAL PASS; Day 6 NOT ELIGIBLE; production NO-GO.

## Authoritative staging update — 8 December 2026 (IST)

- Stage 1 standalone emulator now opens after the native build variant fix; prior SIGSEGV is not reproduced in the verified run.
- One ₹200 Razorpay Test Mode payment and paid staging application order are verified, along with customer history, owner kitchen transitions to Food ready, owner assignment and delivery-agent authentication/assignment acceptance.
- Webhook delivery is blocked by an incorrectly saved URL with a trailing encoded `Copy webhook URL` suffix. Valid webhook, failure/cancel/refund cases and pickup/delivery completion remain open.
- App/backend 349 passed/0 failed/3 skipped; Functions 116 passed; ESLint, TypeScript and Gradle build passed. No production promotion/deploy. Worktree not checkpointed because broad existing changes remain.
- Day 5 CONDITIONAL PASS; Day 6 NOT ELIGIBLE; production NO-GO.

## Final verification continuation — 8 December 2026 (IST)

- Automated gate: app/backend **349 pass / 0 fail / 3 skipped**; Functions **116 pass / 0 fail**; ESLint, app/Functions TypeScript and `git diff --check` pass. Three skips are opt-in remote import reconciliation tests that target production; not run.
- Android: `assembleStage1Standalone` succeeded and APK installed/launched on the Stage 1 emulator. OS foreground/process checks passed and no fatal crash appeared in the inspected logs; this is not a visual workflow or physical-device pass.
- Payment: Test Mode webhook settings currently contain the exact URL and five expected events; invalid HMAC rejected with 401. Valid Razorpay delivery, secret-match proof, failure/cancel/refund/reconciliation, webhook idempotency and automatic Realtime/GPS/notifications remain unverified.
- No new orders or payments, production traffic/deployment, COD migration, or notification send occurred. Existing broad dirty worktree remains preserved; no commit was created.
- **Day 5: CONDITIONAL PASS. Day 6: NOT ELIGIBLE. Production: NO-GO.** Promotion is not eligible until mandatory signed webhook/payment exceptions and protected workflow requirements are demonstrated and reviewed.
# 2026-12-08 release-gate evidence

- Read-only Supabase staging inventory: `desii-razorpay` ACTIVE v2; required Razorpay secret names exist; `DESII_WEB_ORIGIN` missing. No secret values surfaced.
- Browser automation host unavailable, so provider dashboard replay could not be attempted. No new provider API request or transaction was made; existing ₹200 cart estimate remained unchanged.
- Emulator foreground shows Stage 1 customer home and synthetic menu. Physical device absent. Focused local Razorpay signature/order lookup tests: 6 passed, 0 failed.
- Release decision remains **NO-GO** pending provider-signed webhook plus DB idempotency proof, authenticated payment reliability/refund/reconciliation, browser origin decision, and physical-device acceptance as applicable. No commit: existing workspace is broadly dirty; review/stage only isolated task changes before requesting commit approval.
# Release gate — 9 December 2026 (IST)

- Dashboard Test Mode configuration is correct: enabled endpoint is the staging function URL with five supported events. The endpoint secret is masked and cannot be proven equal to the staging secret.
- Staging data baseline: 1 completed paid order, 1 paid and 1 pending payment intent, no webhook event rows, no duplicate captures or refunds. No changes were made.
- App/backend tests 349 pass/0 fail/3 skipped; Functions 116 pass; lint, app/Functions TS, Stage1Standalone Gradle and diff checks pass. `npm audit` unavailable because npm registry DNS failed.
- Android build passes; current USB device unauthorized. Browser origin missing. Worktree is 183 entries and remains unstaged.
- **Day 5 CONDITIONAL PASS · Day 6 NOT ELIGIBLE · Android PARTIAL · Production NO-GO.** No candidate promoted or committed.

Additional 9 Dec pass: npm/staging DNS and Supabase CLI/browser access failed; ADB phone remains unauthorized. Full worktree semantic review remains incomplete. The repository preserves grouped checkpoint counts but no standalone 40-row checklist was found. No new point is counted: 14/40 (35%).

9 Dec recheck: app/backend 349 pass/0 fail/3 skip; Functions 116 pass/0 fail; lint, both typechecks, web export, six focused payment tests, and Stage1Standalone build pass. No webhook/payment/refund/device workflow was newly accepted. Worktree remains unchanged at 183 entries; checkpoint `9783077`; no staging or commit.

### Final blocker follow-up — 9 December 2026

Three staging auth error-classification tests passed and app typecheck passed. Workstation staging health probe remains blocked by DNS; Android hostname ping was DNS/ICMP only. The app error fix has not been rebuilt/installed, and user-reported sign-in failure is unresolved at provider level. Razorpay Test Mode config is read-only verified, but webhook delivery and payment flows remain untested. No new score awarded; preserve 14/40 until the 40-row evidence mapping is restored. Worktree remains uncommitted. **Day 5 CONDITIONAL PASS · Day 6 NOT ELIGIBLE · Android PARTIAL · Production NO-GO.**

Post-fix: app tests 354/0/3, lint/typecheck/diff check pass; Stage1Standalone local build passed (814 tasks, 31 executed). No install because the foreground app was WhatsApp. Device acceptance and staging provider sign-in remain open.

Physical staging diagnostics: latest APK installed with data preserved; staging URL/public key verified in bundle without outputting values; Android TLS/HTTP health response confirmed. The auth failure is still unresolved until the user makes one attempt using the updated diagnostic build. No new score awarded because the original checkpoint item mapping is unavailable.
