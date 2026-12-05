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
