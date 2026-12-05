# Seven-day MVP completion roadmap

Day 1 is 2026-12-05 (Asia/Kolkata); Days 2–7 are December 6–11, 2026. Dates are targets, not release guarantees. Estimate: approximately 70–120 engineering hours across implementation and QA, plus provider/DNS/account waits. One engineer at eight hours/day has 56 hours across seven days; the full scope therefore requires reduced launch scope or additional engineering/QA capacity. No parallel agents were used for this audit.

| Day | Priority / work | Estimated effort | Exit evidence and dependencies |
|---|---|---|---|
| 1 — Dec 5 | Audit, source inventory, baseline checks and five documents | Completed audit pass; runtime/provider validation remains open | Typechecks and export pass; broad suite failures recorded. No login changes. |
| 2 — closure | Local regressions, lint, staging environment/runtime, read-only hosted comparison and reviewed checkpoint | Local gates passed; hosted acceptance conditional | See RELEASE_TRACKER.md; no login implementation today. |
| 3 — next | Triage B20 dependency advisories/reachability, then review prior source baseline and deployment provenance; approve staging-only catalog and payment/dispatcher deployment plan; fix remaining non-auth core/UI contracts | 8–12h | Reproducible source checkout and manifest; staging catalog/actions tested where existing sessions permit. Auth-dependent acceptance remains blocked, not complete. |
| 4 | Sandbox commerce/recovery/refund and owner kitchen tests; secure notifications queue/Cron/FCM setup in staging after approval | 10–16h | Real-session cases only if already authorized sessions exist; otherwise execute local SQL/provider-boundary coverage and retain explicit hosted blockers. |
| 5 | Android build/signing, navigation/tracking permissions, overflow/offline tests and release baseline validation | 10–16h | Emulator and physical device evidence; USB phone must be authorized. Session-dependent work may carry into Day 6. |
| 6 | MSG91 Email OTP implementation/configuration, verified identity mappings and staff grant contract; real email and role/RLS tests | 12–18h plus DNS waits | Separate explicit authorization for auth/schema/provider changes. Never issue fake sessions or grant roles from frontend metadata. |
| 7 | Complete blocked paid-order/notification/role/device E2E; data integrity/backup restore; signed artifact and approval review | 8–16h | Production NO-GO if any critical dependency fails; schedule extension rather than bypassing login/RLS or claiming tests passed. |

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
