# Seven-day MVP completion roadmap

Day 1 is 2026-12-05 (Asia/Kolkata); Days 2–7 are December 6–11, 2026. Dates are targets, not release guarantees. Estimate: approximately 70–120 engineering hours across implementation and QA, plus provider/DNS/account waits. One engineer at eight hours/day has 56 hours across seven days; the full scope therefore requires reduced launch scope or additional engineering/QA capacity. No parallel agents were used for this audit.

| Day | Priority / work | Estimated effort | Exit evidence and dependencies |
|---|---|---|---|
| 1 — Dec 5 | Audit, source inventory, baseline checks and five documents | Completed audit pass; runtime/provider validation remains open | Typechecks and export pass; broad suite failures recorded. No login changes. |
| 2 — CLOSED | **CONDITIONAL PASS**: 276 app/backend and 116 Functions tests passed; 3 explicit remote skips; lint, typechecks/export and staging environment repair passed; emulator entry verified | Checkpoints 91debf8 / 54d8784 | Production remains NO-GO; open gates retained. |
| 3 — next | Security triage and compatible fixes; preserve/review prior workspace; identify deployed revisions; promotion workflow; synthetic staging catalog; schema/migration/identity/RLS verification; delivery-agent SQL phone dependency and backend role isolation | 12–20h, capacity-dependent | Complete the checklist below with evidence; no login or MSG91 implementation. Unfinished P0 work is carried forward explicitly. |
| 4 | Protected customer, owner and delivery workflows: profile/address CRUD, menu/search/cart, order state/recovery, kitchen, assignment/revocation, tracking and permissions | 10–16h | Use existing controlled authorized sessions; record denied cross-role/cross-user access. If no valid session is available, remain blocked until Day 6 and rerun afterward. |
| 5 | Razorpay sandbox checkout, signature/webhook verification, failure/cancel/replay/refund; notification dispatcher, Cron, FCM registration/retry and role receipts | 10–16h | Staging-only provider setup/transactions and real receipt evidence. No live payments or production data copy. |
| 6 | MSG91 Email OTP implementation/configuration and secure existing-account access; session lifecycle and identity/RLS regression | 12–18h plus DNS waits | Auth changes begin only in the separately authorized Day 6 task. Revalidate protected workflows blocked earlier; never grant roles from frontend input. |
| 7 | Final integrated release verification, physical Android/build/signing, data integrity, backup/restore, promotion and rollback rehearsal | 8–16h | All applicable release blockers resolved and exact artifact reviewed before production approval. Otherwise maintain NO-GO and extend schedule. |

## Critical path

MSG91 verified domain/DNS + SMTP → approved staging identity schema/mappings → real role sessions/RLS → paid order → kitchen/delivery + notifications → device build → release evidence. Collect domain ownership/access prerequisites now without changing MSG91 or login. MSG91 Email OTP implementation/configuration stays on Day 6 as requested. This delays authenticated acceptance and increases Day 7 risk; the date must move if critical evidence is unavailable.

## Launch gates

- P0 defects resolved with current evidence; P1 core journeys accepted or explicitly scoped out.
- Root/functions checks, lint, meaningful regression suite and staging database tests pass; skipped tests explained.
- Actual customer/owner/agent workflows, token expiry/refresh/logout and denied-access cases pass.
- Payment verification/webhook replay and recovery tested; live payments remain disabled until approval.
- Existing records and UID ownership reconciled, RLS enabled, secrets server-only, backup restore verified.
- Signed Android artifact tested on physical device; navigation/notification behavior documented.

## Scope discipline

Keep existing UI. Use the existing external Mappls navigation path for MVP if accepted; embedded voice/rerouting and advanced geocoding are P3 unless required for launch. Loyalty expansion and additional dashboards are P3. COD migration stays excluded; do not auto-apply pending migrations. Do not delete Firebase users/data or disable authorization during preparation.

## Revised Day 3 implementation checklist

These are pending implementation tasks, not completed work. Preserve the existing UI and ownership model. Sequence preparation and local tests before any approved staging mutation.

- [ ] **D3-01 — B20 / P0: Dependency security.** Reproduce the 1 critical and 26 high advisory entries; record dependency paths, versions, production-bundle versus development-tool reachability, exploit prerequisites and compatible remedies. Triage the 14 moderate entries as well. Implement targeted compatible fixes with reviewed package/lockfile diffs. No force updates or blind SDK downgrade. Rerun affected tests, lint/typechecks/export and the audit; unresolved advisories need documented risk decisions, not false closure.
- [ ] **D3-02 — B19 / P0: Preserve workspace.** Inventory staged, unstaged, deleted and untracked files against 91debf8/54d8784. Identify prior user work, conflicts, missing tracked dependencies and unfinished auth/native changes. Preserve them; assemble a reviewed reproducible baseline/checkpoint without reset/discard or blind commits. Verify a separate checkout with its lockfile.
- [ ] **D3-03 — B19 / P0: Deployment provenance.** Identify staging and production frontend artifact IDs/hosting URLs and Git SHAs; map backend function versions to source/artifact hashes and SQL versions. Mark unknown mappings explicitly; platform function versions alone are not Git revisions.
- [ ] **D3-04 — B06/B15/B19 / P0: Promotion workflow.** Define immutable build manifest, environment-specific public configuration and server secrets, staging acceptance gates, production approval, health checks and retained rollback artifacts. Rehearse in staging only. Never change production traffic without approval.
- [ ] **D3-05 — B18 / P0: Safe staging data.** Prepare an idempotent staging-only synthetic restaurant/category/menu seed, explicit staging project assertion and before/after counts. Use synthetic business records only; preserve existing staging identities and do not import production customers, orders or payments. Verify frontend catalog reads under RLS using an existing authorized test session where available.
- [ ] **D3-06 — B02/B11/B15 / P0: Database verification.** Compare schema, relationships, constraints/indexes, individual migration versions, identity-map invariants, policies and grants. Confirm RLS remains enabled. Use local database tests and controlled staging sessions; no blanket migration push and no COD migration. Do not alter login/session issuance or MSG91 configuration. Record inaccessible session-dependent checks as blocked.
- [ ] **D3-07 — B04 / P0: Delivery-agent SQL dependency.** Design and implement a narrowly scoped, reviewed staging SQL repair so staff management relies on trusted existing account/identity/membership records rather than requiring a Firebase phone record. Preserve legacy IDs and phone contact data. Do not change login, create fake verified identities, auto-map users by unverified email or broaden customer privileges. Test grant/revoke/reassignment, unknown account and unauthorized owner/customer cases locally, then in approved staging with controlled sessions. Hosted acceptance stays open until observed.
- [ ] **D3-08 — B02/B04/B18 / P0/P1: Backend APIs and isolation.** Verify request validation, CRUD ownership, role checks, pagination, loading/empty/error behavior and cross-user/cross-shop denial. Record actual backend responses for customer/owner/agent sessions; unit mocks alone cannot close hosted isolation. Document missing deployed functions/secrets for Day 5 without claiming they work.

Day 3 exit: reviewed baseline and provenance, targeted security fixes verified (or remaining risks explicit), safe staging catalog verified, database/API isolation evidence, scoped delivery SQL repair tested without login changes, updated blockers and reviewed checkpoint. If a prerequisite is unavailable, record owner/action/evidence needed and keep its critical gate open.

## Scheduling constraints

Days are plan phases, not permission to skip acceptance gates. Protected workflows are Day 4, Razorpay/notifications Day 5, MSG91 Email OTP Day 6, final release verification Day 7. External prerequisites can be collected earlier without implementing authentication. Lack of usable existing sessions may defer hosted acceptance until after Day 6; it never authorizes RLS/authentication bypass or an unsupported completion claim. Production stays NO-GO until every applicable release blocker is resolved.

## Day 3 execution status

D3-01 partially complete: safe compatible patches tested; remaining tar high and moderate risks open. D3-02 inventory reviewed/preserved, no conflicts found; full reproducible baseline still incomplete. D3-03 unknown deployed Git SHAs remain a blocker. D3-04 future artifact stamping and workflow implemented, not production-rehearsed. D3-05 synthetic application/catalog seed verified; Auth test accounts intentionally not fabricated. D3-06 metadata and database-role/anonymous isolation checked; genuine JWT policies/complete API sessions still open. D3-07 backward-compatible staff SQL installed/tested in staging; email-only login remains Day 6. D3-08 partial hosted coverage; full protected workflow acceptance remains Day 4/Day 6. None of these partial tasks is marked fully complete.

Day 4 retains protected workflows with existing authorized sessions only; Day 5 Razorpay/notifications, Day 6 MSG91 Email OTP, Day 7 final release verification. Staging fixtures retain disabled ordering flags pending explicit controlled test-shop enablement. Unavailable sessions or unpaid online checkout are blockers, never justification for fake orders or permission bypass.


## Day 3 final verification — December 5, 2026 (authoritative update)

Day numbers are work phases; December 5 is the evidence date, not proof that seven calendar days of work elapsed.

- Day 3 remains CONDITIONAL PASS; closure review required before starting Day 4. Security critical/high entries fixed; 16 moderate risks and genuine role/API gates remain.
- Day 4 prerequisites: review this closure, provide existing authorized sessions through supported login when available, establish staging identity compatibility, approve exact protected fixture workflow scope. No passwords or tokens in chat. Do not fabricate sessions to meet the schedule.
- Day 4: protected profile/address/cart/order/kitchen/delivery/tracking journeys and invalid/cross-role cases. Defer blocked acceptance explicitly until Day 6 if existing login cannot supply valid sessions.
- Day 5: separately configured staging Razorpay sandbox and notification dispatcher/Cron/FCM; payment recovery and real device receipt evidence.
- Day 6: MSG91 Email OTP and account migration, domain/DNS/provider readiness, session refresh/logout and real JWT ownership regression. No implementation moved forward into Day 3.
- Day 7: full release artifact/signing, physical journeys, restore and rollback rehearsal, exact versioned promotion only after all gates pass.

Estimates remaining: moderate parent-chain fixes 4–12h plus compatibility risk; genuine role verification 3–6h after sessions; provider workflows 10–16h; authentication 12–18h plus external DNS/provider waits; release/device acceptance 8–16h. These are estimates, not completed work or deadline guarantees.

## Day 3 continuation — December 5, 2026

Day 3 engineering is conditionally complete; see DAY_3_CONTINUATION_REPORT.md for evidence. Do not repeat staging demo authentication setup.

Day 4 priorities:
1. Finish natural JWT expiry/refresh and the two hosted probes after the user signs in to Supabase CLI; do not paste a CLI token into chat.
2. After the user reviews the Android security warning, verify owner and delivery protected screens on the emulator; do not bypass it.
3. Exercise seeded catalog, search, cart, address, owner menu/kitchen, delivery assignment/status, realtime, and denied cross-account/role operations with the six existing staging identities.
4. Do not claim order persistence or a completed paid workflow until the staging payment/order path is deployed and verified. Razorpay and notifications remain Day 5; MSG91 Email OTP remains Day 6.
5. Keep production NO-GO. Historical deployed revisions and backup/restore evidence remain Day 7 blockers.

Day 5 deployment prerequisites from the actual Function sources—including staging-only secret names, candidate Razorpay webhook URL/events, FCM service account, Vault key and guarded Cron order—are recorded in DAY_3_CONTINUATION_REPORT.md. No secrets or notifications were added during Day 3.

## Day 3 final closeout — December 6, 2026

Day 3 remains **CONDITIONAL PASS**. The original signed JWT was denied by PostgREST at exp +120.249 seconds (401, no profile rows), and Auth denied it at +121.383 seconds (403); refresh afterward restored normal own-profile access. The +30.208-second probe still returned one own-profile row, and the precise clock-skew tolerance is not established. Delivery-agent protected-screen acceptance is still pending because the physical app was covered by an unexpected Truecaller overlay and the emulator was not in Stage 1.

**Day 4 is NOT ELIGIBLE and has not started.** Revisit only after a safe delivery-agent device session is accepted and the short-expiry window is reviewed; then continue synthetic cart, address, owner queue, assignment, status and realtime tests. Do not create real orders/payments.

Day 5 remains Razorpay sandbox and notification dispatcher/Cron/FCM staging setup. Day 6 remains MSG91 Email OTP. Day 7 remains release signing, source provenance, backup/PITR coverage, isolated restore, full device acceptance and controlled promotion review. Production remains **NO-GO**; 16 moderate advisories, missing recoverable backups, unknown deployed Git provenance, and no staging Razorpay/notification function remain open.


## Day 4 continuation closeout — December 6, 2026 (IST)

Day 4 is **CONDITIONAL PASS**, limited to protected route regression, native staging catalog render, owner/delivery dashboard role checks, 6/6 hosted quote validations, existing 55/55 role/RLS evidence, test/type/lint/web export and Stage 1 debug build. Day 5 is **NOT ELIGIBLE** until order persistence, owner kitchen, delivery assignment/status and tracking can be safely verified with synthetic fixtures. Then Day 5 may handle Razorpay sandbox/notifications; Day 6 remains MSG91 Email OTP; Day 7 remains release and rollback verification. Production stays NO-GO due absent staging payment/dispatcher functions, incomplete workflow acceptance, advisory refresh, backup/PITR and unknown deployment SHAs. See `DAY_4_IMPLEMENTATION_REPORT.md`.

## Day 4 continuation status — December 7, 2026

Day 4 remains CONDITIONAL PASS at 6/13 verified journeys. Keep Day 5 blocked until staging DNS and CLI access are restored, payment endpoint/secrets are safely verified, notification dispatch is isolated to synthetic recipients, and the order lifecycle path is authorized. Continue with sandbox payment/notifications only after those gates; MSG91 remains Day 6. Production stays NO-GO pending backup/restore, source provenance, fresh dependency assessment, authenticated workflow and release signing evidence.

## Day 4 closeout update — 7 December 2026 (IST)

Day 4 remains **CONDITIONAL PASS** and Day 5 **NOT ELIGIBLE**. Recent native emulator evidence confirms menu rendering and cart add/quantity/remove using synthetic staging data. Cart restart persistence is still open because Android showed an ambiguous app chooser. Keep Day 5 focused on staging-only Razorpay and FCM setup after secure credentials and a dedicated staging Firebase project exist; do not start live payments or production notifications. Preserve Day 6 MSG91 Email OTP and Day 7 final release verification. Production remains **NO-GO** until all critical gates are closed.

## Day 5 closeout — 7 December 2026

Day 5 is CONDITIONAL PASS, not end-to-end acceptance. Keep Day 5 blockers open: staging Razorpay secrets/function and sandbox transaction, separate staging Firebase/FCM/Cron, synthetic order-to-delivery lifecycle, dependency follow-up, recovery evidence and source provenance. Day 6 remains planned only; do not modify authentication today. Day 4 remains CONDITIONAL PASS; production NO-GO.
# Day 5 gate refresh — 9 December 2026

- Keep Day 5 at **CONDITIONAL PASS**. Staging Razorpay dashboard config is correct, but event replay, valid webhook/database processing and duplicate safety are not proven.
- Day 6 remains **NOT ELIGIBLE** until Day 5 payment/webhook and Android release gates are resolved.
- Current test baseline: app/backend 349 pass, 0 fail, 3 skipped; Functions 116 pass; lint, TS and staging Android build pass. Fresh npm audit blocked by registry DNS.
- Production remains **NO-GO**. Do not promote from staging until signed webhook, payment edge cases, authorized browser origin (if in release scope) and device checks are evidenced.

9 Dec follow-up adds no new verified release criterion. Keep Day 5 CONDITIONAL PASS, Day 6 NOT ELIGIBLE, Android PARTIAL and Production NO-GO until the recorded blockers are cleared.

9 Dec recheck confirms the same gate: automated checks and staging Android build pass, but no additional hosted webhook/payment or authorized-device acceptance was obtained. Keep Day 6 NOT ELIGIBLE and production NO-GO.

## Final Day 5 follow-up — 9 December 2026

Day 5 remains **CONDITIONAL PASS**. Safe auth error classification is implemented locally and covered (3/3); actual demo credentials/session still need staging verification. Razorpay Test Mode webhook configuration is confirmed, but hosted delivery/payment/refund/order tests remain open. Keep Day 6 **NOT ELIGIBLE**, Android **PARTIAL**, and production **NO-GO**. Do not count local fixture tests as hosted integration evidence.

The safe staging sign-in diagnostics now build into the Stage1 APK and pass app tests/typecheck/lint. Device retest remains pending because the phone was in another app; no authenticated workflow is accepted.
