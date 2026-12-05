# Feature checklist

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
- [ ] Full regression suite green: seven failures remain, recorded in PROJECT_PROGRESS.md.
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
