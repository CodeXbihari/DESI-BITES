# Seven-day MVP completion roadmap

Day 1 is 2026-12-05 (Asia/Kolkata); Days 2–7 are December 6–11, 2026. Dates are targets, not release guarantees. Estimate: approximately 70–120 engineering hours across implementation and QA, plus provider/DNS/account waits. One engineer at eight hours/day has 56 hours across seven days; the full scope therefore requires reduced launch scope or additional engineering/QA capacity. No parallel agents were used for this audit.

| Day | Priority / work | Estimated effort | Exit evidence and dependencies |
|---|---|---|---|
| 1 — Dec 5 | Audit, source inventory, baseline checks and five documents | Completed audit pass; runtime/provider validation remains open | Typechecks and export pass; broad suite failures recorded. No login changes. |
| 2 — Dec 6 | P0/P1: select explicit staging env, establish reproducible Node/JDK/SDK; repair test imports/obsolete fixtures, lint setup, actual Android variant; read-only hosted inventory; MSG91 DNS/SMTP preparation | 8–12h | Same target across auth/data/functions, repeatable local checks, exact credential/config gaps documented. No auth changes until separately approved. |
| 3 — Dec 7 | P0: approved staging email auth/identity work, existing UID mapping and staff grant contract; negative RLS and refresh/logout tests | 12–18h | Actual inbox code creates valid session; wrong/expired/replayed OTP rejected; customer cannot read another user or grant roles. Requires SMTP/domain and migration approval. |
| 4 — Dec 8 | P0: customer cart/address/quote/checkout, Razorpay sandbox server verification, webhook deduplication, order recovery, refund | 10–16h | Real sandbox receipt with redacted IDs; precisely one order; unpaid online attempt excluded from kitchen; refund confirmed. Requires staging role sessions/secrets. |
| 5 — Dec 9 | P1: owner kitchen/status/menu, delivery grants/assignment; Cron/FCM queue, retry and device registration | 10–14h | Customer order appears live to owner and assigned agent; authorized recipients receive foreground/background push once; revoked agent loses access. |
| 6 — Dec 10 | P1: physical Android staging build, navigation links/maps/GPS lease/privacy and stop conditions; overflow, error/offline and restart QA | 10–16h | Installable staging artifact, permission-denial and connectivity handling, tracking ends after completion/cancellation, real device screenshots/evidence. Requires USB authorization, compatible SDK and maps registration. |
| 7 — Dec 11 | P0: regression closure, data counts/relationships, backup and restore rehearsal, release signing/internal APK, release review | 8–12h | All launch gates below pass. Production switch/live payments only after explicit approval. If blockers remain, issue no-go with revised date. |

## Critical path

MSG91 verified domain/DNS + SMTP → approved staging identity schema/mappings → real role sessions/RLS → paid order → kitchen/delivery + notifications → device build → release evidence. Start external domain/provider setup immediately because DNS and approval lead times cannot be compressed by coding.

## Launch gates

- P0 defects resolved with current evidence; P1 core journeys accepted or explicitly scoped out.
- Root/functions checks, lint, meaningful regression suite and staging database tests pass; skipped tests explained.
- Actual customer/owner/agent workflows, token expiry/refresh/logout and denied-access cases pass.
- Payment verification/webhook replay and recovery tested; live payments remain disabled until approval.
- Existing records and UID ownership reconciled, RLS enabled, secrets server-only, backup restore verified.
- Signed Android artifact tested on physical device; navigation/notification behavior documented.

## Scope discipline

Keep existing UI. Use the existing external Mappls navigation path for MVP if accepted; embedded voice/rerouting and advanced geocoding are P3 unless required for launch. Loyalty expansion and additional dashboards are P3. COD migration stays excluded; do not auto-apply pending migrations. Do not delete Firebase users/data or disable authorization during preparation.
