# Feature checklist

## Official Day 2 closure — current status

**CLOSED with CONDITIONAL PASS. Production remains NO-GO.** Checkpoints: 91debf8 and 54d8784. Earlier lists below are historical; this section supersedes intermediate failures/statuses without removing their evidence.

- [x] App/backend tests: 276 passed, 0 failed, 3 documented opt-in remote skips.
- [x] Functions tests: 116 passed, 0 failed.
- [x] ESLint, App/Functions TypeScript and web export passed.
- [x] Explicit staging startup and Expo dotenv override fixed.
- [x] Existing Android emulator staging client entry screen verified.
- [ ] Day 3: advisory reachability/compatible security fixes; prior workspace preservation and reproducible baseline; deployed revision identification and promotion workflow.
- [ ] Day 3: synthetic staging restaurant/menu, schema/migration/identity/RLS checks, delivery-agent SQL phone dependency repair and backend role isolation. Full criteria: 7_DAY_ROADMAP.md D3-01–08.
- [ ] Day 4: protected customer/owner/delivery workflows using valid existing controlled sessions; record blockers if unavailable.
- [ ] Day 5: Razorpay sandbox and real notification integration acceptance.
- [ ] Day 6: MSG91 Email OTP implementation and session/identity regression; no auth implementation during this closure.
- [ ] Day 7: complete integrated acceptance, physical device/signed artifact, integrity/backup/rollback and production approval.

All unresolved P0/P1/P2 issues remain tracked in BUG_TRACKER.md. Synthetic staging data must not contain production customers/orders/payments. Keep RLS enabled, preserve legacy ownership, avoid force dependency updates, and require approval before production deployment. Completed Day 2 checks are not rerun merely to close documentation.

Status means evidence available on Day 1, December 5, 2026. “Source present” does not mean hosted or device operation passed. Working is used only for a check actually executed.

| Feature | Priority | Status | Verification needed / issue |
|---|---|---|---|
| TypeScript app/functions | P1 | Working: checks passed | Continue after fixes |
| Web compilation | P1 | Working: export passed | Interactive runtime still pending |
| Email login, registration, resend | P0 | Partially working: source only | SMTP delivery, identity schema and real sessions B01–B03 |
| Supabase session persistence/refresh/logout | P0 | Partially working: adapter unit coverage | Real web/Android expiry, relaunch and sign-out B02 |
| Legacy account ownership | P0 | Missing verified cutover evidence | Preserve UID ownership; operator mapping B11/B15 |
| Menu/categories/search/details | P1 | Partially working: UI/repository present | Read live staging catalog, unavailable items, exact item counts |
| Cart/quantity/removal | P1 | Partially working: local unit coverage | Device persistence, price-change and checkout integration |
| Profile/addresses | P1 | Partially working: RPC/UI present | Cross-user RLS, default address and CRUD errors |
| Contact phone outside auth | P1 | Incomplete for new email accounts | Business decision and verified storage B11 |
| Delivery radius/minimum/fee | P1 | Source present | Verify hosted shop uses requested 3km/₹200/₹0; test edge distances |
| Checkout/order creation/recovery | P0 | Partially working: source + local tests | Real server quote/payment and duplicate-order test B05 |
| Razorpay verification/refunds/webhooks | P0 | Partially working: server implementation | Actual sandbox transactions/signatures/replay B05 |
| Order history/details/tracking | P1 | Partially working: source + render tests | Paid order returns correct persisted history and location |
| Live owner kitchen/menu/status | P1 | Partially working: Supabase transport present | Real owner role and Realtime B02/B15 |
| Add/remove delivery agent | P0 | Broken source contract for new email users | Phone requirement contradicts email UI B04 |
| Agent assignment/status | P1 | Partially working | Real memberships and denied-other-agent checks |
| FCM/Cron/notifications | P1 | Partially working | Hosted schedule, retries and actual role receipts B08 |
| Map display/navigation link | P1 | Partially working | Physical SDK/key/permission checks B09 |
| Embedded turn-by-turn/voice/reroute | P3 | Missing from inspected app implementation | External navigation is current MVP candidate |
| Lint | P1 | Missing | B10 |
| Complete automated regression | P1 | Failed baseline | B07: 252 pass / 10 fail / 3 skip |
| Android release/APK/signing | P0 | Incomplete | B06/B16; debug signing in release config |
| Physical-device acceptance | P0 | Blocked/unverified | ADB sandbox error; authorized device required |
| Loyalty benefits/promotions | P2 | Placeholder/partial | B13; avoid unsupported promises |
| Backup/rollback and integrity | P0 | Missing current execution evidence | B15 |
| COD migration | Excluded | Intentionally not audited/applied | Existing exclusion persists |

Historical Firebase components remain in legacy Functions/emulator sources and Supabase third-party provider config. Active app sign-in has Supabase Auth source. Neither legacy hosted endpoint removal nor completed production auth migration is asserted.

## Day 2 verification delta

- [x] History adapter paging implemented against existing Supabase order_status_history query; 137-event pagination and error/identity cases pass locally.
- [x] Existing owner “Load more history” contract receives truthful continuation state; customer history repository retrieves all pages.
- [x] Explicit staging configuration check and safe command selection tested (2 launcher tests).
- [x] Admin/staff/Realtime contract tests execute with Node resolver (6 passing).
- [x] Focused account/cart/checkout/history and baseline local database suite: 69 passing.
- [x] App/functions typechecks and web export pass after changes.
- [ ] Hosted history UI/RLS acceptance using real authenticated sessions.
- [x] Full regression suite green at official closure; the earlier seven-failure state is superseded by 276 passed / 0 failed / 3 skipped.
- [ ] Android stage1 build/install after corrected command.
- [ ] Login/SMTP/identity and email staff grants: deliberately not modified today.
- [ ] Payment/notifications/navigation complete live acceptance.

These checks do not mark the overall essential application complete. All statuses in the Day 1 table remain valid except the scoped repairs recorded above.

## Day 2 closure delta (supersedes earlier test counts)

- [x] Root/backend tests: 276 passed, zero failed, 3 opt-in remote skips explained in RELEASE_TRACKER.md.
- [x] Functions tests: 116 passed, zero failed/skipped.
- [x] ESLint configured and run successfully; App/Functions TypeScript pass.
- [x] Interactive staging onboarding/Skip rendered in Safari; Metro dotenv override defect reproduced and fixed.
- [x] Corrected staging bundle on existing Android emulator client reaches entry screen without setup error.
- [x] Explicit read-only staging/production table/RLS/count/migration/function metadata compared.
- [ ] Post-fix protected Safari workflow, physical phone authorization and fresh signed Android build.
- [ ] Staging catalog (currently empty), Razorpay and notification dispatcher (currently absent), actual hosted transactional acceptance.
- [ ] Production deployment provenance/rollback artifact and reproducible reviewed source baseline.
- [ ] MSG91 Email OTP implementation: Day 6, untouched in Day 2.

Overall status: CONDITIONAL PASS locally, production NO-GO. See RELEASE_TRACKER.md for exact gate evidence.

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

## Day 3 continuation — evidence update

- [x] Synthetic staging catalog seed applied and conflict-safe: two shops, categories, eight menu rows, zero orders.
- [x] qa3-restaurant staging quote setup: 3 km, ₹200 minimum, ₹0 fee; hosted quote validation 6/6.
- [x] Direct order inserts were denied for all six demo roles by hosted RLS; 53 checks passed in the expanded hosted run.
- [x] Dependency audit: 0 critical / 0 high; 16 moderate advisories remain open.
- [x] Stage 1 Android debug build; app suite 296 pass/0 fail/3 skip; Functions 116/0; lint and typechecks passed.
- [ ] Two hosted probes require Supabase CLI login; latest full retry stopped before checks on a provider sign-in failure.
- [ ] Natural JWT expiry/refresh; emulator owner and delivery screens; physical device protected acceptance.
- [ ] Persisted orders, kitchen, assignment, payment, notification, release signing, provenance, backup and rollback acceptance.

These results do not establish production readiness. See DAY_3_CONTINUATION_REPORT.md.

## Final verification update — December 6, 2026

- [x] Natural-expiry check with the original provider-issued JWT: at +120.249 s PostgREST returned HTTP 401 and no profile rows; Auth returned HTTP 403. The same expired token was not refreshed before these checks. Explicit refresh afterward succeeded and the new token read only its own profile.
- [ ] Explain or formally accept the unquantified short clock-skew window: the same token read one own-profile row at +30.208 s. Supabase documents clock drift of tens of seconds, but no exact acceptance leeway was observed.
- [x] Reproduce and classify the owner payment error: staging `desii-razorpay` is not deployed; owner payment-ledger invocation returns HTTP 404. Client error mapping now produces a specific unavailable-service message and regression coverage passes; the message was not reverified on-device.
- [ ] Delivery-agent protected UI on Android: stopped because the phone showed an unexpected Truecaller overlay and the emulator was in Expo Go. No warning was bypassed.
- [ ] Enable and verify a recoverable backup path and isolated restore; current physical backup lists are empty and PITR is disabled.
- [ ] Record Git revision provenance for deployed app/functions; current platform metadata exposes function versions/build digests but no corresponding Git SHAs.
- [ ] Resolve or disposition 16 moderate npm audit entries; current high and critical counts are both zero.

Final automated verification: app/backend **302 passed / 0 failed / 3 skipped**; Functions **116 passed / 0 failed**; ESLint, both TypeScript checks, staging environment guard, staging web export and Stage 1 Android build passed. Day 3 CONDITIONAL PASS; Day 4 NOT ELIGIBLE; production NO-GO.


## Day 4 continuation evidence — December 6, 2026 (IST)

Verified in the current staging scope: role-routing regressions; physical Stage 1 synthetic customer sign-in and fetched native menu rendering; emulator owner and delivery protected dashboards; hosted quote rules (6/6); existing six-account hosted identity/RLS suite (55/55); app tests 326/0/3 skipped, Functions 116/0, lint, both TypeScript checks, staging guard, two web exports and Stage 1 debug build. These checks do not complete cart interactions, persisted orders, kitchen transition, delivery assignment/status, realtime tracking, payment or notification workflows. Mark those unchecked until an end-to-end fixture run proves them. Scoped Day 4 workflow evidence is 6/13 (46%); see the denominator in `DAY_4_IMPLEMENTATION_REPORT.md`. Production remains NO-GO.

## Day 4 continuation update — December 7, 2026

- [x] Cart snapshot persistence implemented per signed-in account, bounded/validated, with restore gating and four passing unit tests.
- [ ] Native cart add, quantity, remove, and relaunch behavior remains unverified because the emulator cannot resolve the staging Supabase hostname.
- [x] Complete app/backend suite: 330 passed, zero failed, three documented skips; Functions suite: 116 passed, zero failed.
- [x] ESLint, both TypeScript checks, staging configuration guard, both staging web exports, Stage 1 Android debug build and whitespace diff check passed.
- [ ] Staging Razorpay function/secrets inventory, sandbox checkout and payment confirmation remain unverified; CLI inventory failed with TransportError.
- [ ] Notification dispatcher is not ready for synthetic-only deployment: source lacks a synthetic recipient/device allowlist and points at production Firebase project ID. No notification was sent.
- [ ] Order persistence and all owner kitchen/delivery assignment/status/tracking steps remain unverified; no order was created. COD remains explicitly excluded.
- [ ] Backup/PITR restore rehearsal and historical deployed source SHA remain open.

Day 4 remains 6/13 workflows verified (46%). Overall MVP estimate, using the 22 P0/P1 rows in the project checklist and counting only fully verified rows, is 5/22 (23%); this is an evidence ratio, not implementation-completeness or production-readiness.

## Verification update — 7 December 2026 (IST)

Native Stage 1 staging customer-home menu rendering and cart add/quantity/remove behavior were observed on the emulator using synthetic menu data. Cart restoration after process restart is **not verified** because Android presented an ambiguous app chooser and interaction stopped. Customer-role login was not verified in that emulator session. No order/payment/notification workflow is marked complete. Automated checks: 337 app/backend passed, 3 documented skips; 116 Functions passed. Keep existing open P0/P1 items open.

## Day 5 evidence update — 7 December 2026

Keep the payment, FCM delivery, complete order lifecycle, persistence-after-restart, owner workflow and delivery workflow rows open. Local Razorpay logic/tests and notification-isolation tests are not hosted payment/notification acceptance. Staging readiness check confirms no Cron, FCM registration, queue or deployed payment/notification function. The 16-moderate dependency advisory audit and backup/PITR gates remain open. Existing verified count remains 5/22; Day 4 workflow count remains 6/13.

## Day 5 final checklist evidence — 7 December 2026

- [x] Razorpay staging function deployed v2; unauthenticated action (401), disallowed Origin (403), bad webhook HMAC (401), and signed no-op handler (200) checked.
- [x] Synthetic Customer 1 backend sign-in, identity mapping, own-profile RLS, cross-profile isolation, customer-without-staff membership, and owner-operation denial checked.
- [x] Authoritative staging quote validation: 6/6 passed. Staging totals: 15 quotes, 0 orders, 0 payment intents, 0 webhook events.
- [ ] Provider sandbox payment, success/failure/cancel, real Razorpay webhook/deduplication, refund/reconciliation, and secure order persistence remain unverified. Test key rotation is unconfirmed; Razorpay dashboard webhook and `DESII_WEB_ORIGIN` are pending.
- [ ] Restaurant acceptance/kitchen status, delivery assignment/pickup/completion, customer tracking/history, and device customer-role navigation remain unverified.
- [ ] FCM dispatch remains blocked: no separate staging Firebase project credentials, allowlists, device token, dispatch function, Cron or pg_net. No push sent.

## Authoritative Day 5 staging checklist — 8 December 2026 (IST)

- [x] Standalone Stage 1 APK rebuilt and launched on Android emulator without observed SIGSEGV or security-warning bypass.
- [x] Native Razorpay Test Mode successful mock-bank payment for ₹200; backend verified payment and created staging order.
- [x] Customer active order/history and owner dashboard display the same paid synthetic order.
- [x] Owner acceptance and kitchen progression through Preparing, Packed and Food ready; owner assigned order to active synthetic delivery agent.
- [x] Synthetic delivery agent signed in, received server-verified role access, saw and accepted assignment.
- [x] Delivery agent marked Picked up → Out for Delivery → Delivered; agent history and customer order history showed terminal state and paid total.
- [x] Order mapper regression tests support the staging Razorpay schema while COD migration remains excluded.
- [ ] Live Realtime propagation while the customer order screen remains open and GPS location synchronization.
- [ ] Razorpay failure/cancel, duplicate callback, refund and reconciliation tests.
- [ ] Valid Razorpay Test Mode webhook delivery. Current dashboard URL appears to contain encoded trailing `Copy webhook URL` text; exact corrected URL is listed in `DAY_5_BLOCKER_REGISTER.md`.
- [ ] Staging notifications, backup/PITR restore evidence and source deployment provenance.

Do not count the new API checks as checkout/order-lifecycle completion. Production remains NO-GO.

## Final verification continuation — 8 December 2026 (IST)

- [x] Staging Razorpay Test Mode dashboard contains the exact webhook URL and the five handler-supported events; no edit was required.
- [x] Exact staging endpoint rejects an unsigned/invalid-signature probe with HTTP 401.
- [x] `desii-razorpay` is active staging v2; the verified Supabase config sets `verify_jwt=false` for the webhook route, while app calls verify their session in-function.
- [x] App/backend 349 passed, Functions 116 passed, lint, app/Functions TypeScript, 17 focused integration-unit tests and diff check passed.
- [x] Standalone Android build and process-level emulator launch passed without observed fatal crash.
- [ ] Valid Razorpay signature, actual provider webhook, duplicate replay and database idempotency remain unverified. Dashboard secret-to-staging secret match is not proven.
- [ ] Failed/cancelled/timeout payment, refund, reconciliation, duplicate capture and client-disconnect recovery remain unverified.
- [ ] Live Realtime propagation, GPS synchronization, native Mappls turn-by-turn, FCM delivery states and physical-device workflows remain unverified.
- [ ] Three opt-in import reconciliation checks target production and remain intentionally skipped under the no-production-traffic restriction.
# Day 5 verification delta — 2026-12-08

- [x] Read-only staging Razorpay function state and secret names verified (no values exposed).
- [x] Emulator Stage 1 home/synthetic menu observed without modifying existing cart/payment state.
- [ ] Provider-signed webhook replay and secret correspondence verified.
- [ ] Database event idempotency/concurrency, payment recovery, refund and reconciliation verified.
- [ ] Browser checkout: `DESII_WEB_ORIGIN` missing.
- [ ] Physical Android workflows: no physical device connected.
# Day 5 final gate — 9 December 2026

- [x] Test Mode webhook configuration, URL, Enabled state and five events verified.
- [ ] Compare webhook signing secret to staging secret (masked; not verifiable from UI).
- [ ] Replay a genuine existing event and verify event-ledger persistence.
- [ ] Repeat event and verify DB/business idempotency/concurrency.
- [ ] Failed/cancelled/delayed/refund/reconciliation/recovery paths verified in current staging run.
- [ ] Browser checkout — no authorized `DESII_WEB_ORIGIN`.
- [x] Stage1Standalone build succeeded; [ ] current Android device authorization/UI flow pending.
- [x] App/backend 349 pass, Functions 116 pass, ESLint, TypeScript and build checks pass; 3 production-only reconciliation tests intentionally skipped.
- [ ] Fresh npm audit — registry DNS failure; last successful report remains the 16-moderate snapshot.

9 Dec recheck: web export and Stage1Standalone build passed again; ADB still reports the USB device unauthorized. The fresh npm audit and hosted webhook replay remain blocked by DNS/browser access. No new Day 5 end-to-end checkpoint is counted.

Further 9 Dec status: webhook replay/signature ledger **BLOCKED**; transaction/refund matrix **BLOCKED** pending explicit approval; browser checkout **BLOCKED** pending exact origin; Android workflows **BLOCKED** pending USB authorization; fresh advisory audit **BLOCKED** by DNS; full semantic worktree review **INCOMPLETE**. Score remains 14/40.

Final follow-up (9 Dec): [x] safe staging auth error classification and regression tests (3/3); [x] read-only Razorpay Test Mode webhook URL/event configuration inspected; [x] synthetic local webhook fixtures (2/2). [ ] hosted Auth response and demo session; [ ] signed webhook delivery/replay and DB idempotency; [ ] payment/refund/order lifecycle; [ ] updated APK/device workflows; [ ] browser checkout origin; [ ] full 183-entry semantic review. No production test or transaction occurred.

Post-fix: [x] app test suite 354 passed, 0 failed, 3 skipped; [x] lint/typecheck; [x] staging APK built with diagnostic message mapping. [ ] install/test updated APK on device (stopped when foreground app was WhatsApp).

Android auth diagnostics update: [x] ADB authorized; [x] latest staging APK reinstalled in place preserving app data; [x] staging Supabase HTTPS health response reached from device; [x] project URL/public key presence verified in bundle without disclosure. [ ] determine current-build sign-in category; [ ] successful session/logout/persistence/protected route.
