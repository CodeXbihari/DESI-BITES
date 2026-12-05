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
