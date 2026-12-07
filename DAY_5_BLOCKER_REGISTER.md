# DESI-BITES — Day 5 blocker register

Updated 7 December 2026 (IST). Staging only. Production remains NO-GO.

| Priority | Blocker | Evidence | Safe closure condition |
| --- | --- | --- | --- |
| P0 | Hosted payment/order acceptance | `desii-razorpay` is not active in staging; four Razorpay/origin secrets absent. No provider test. | Review and deploy only the named staging function with test-only credentials, then verify initiated/verified/cancelled/failed/duplicate/webhook/refund flows. |
| P0 | Complete order lifecycle | No order was created; kitchen and delivery states remain unverified. COD is excluded. | Use an approved synthetic flow backed by payment verification. Do not directly insert orders or touch COD migration. |
| P0 | Production identity/auth migration | Production and shared migration lineage still depend on the legacy Firebase subject mapping; staging has a Supabase Auth override for demo identity. MSG91 email flow is not implemented. | Day 6 plan and verified session issuance/identity mapping, followed by real RLS tests. No auth change today. |
| P1 | FCM staging environment | Staging app Google Services config points to placeholder `demo-desiibites-stage1`; no dedicated staging Firebase project/service account. | Create separate Firebase staging project/app, register package, configure test-only credentials and verify IAM. Never reuse production credentials. |
| P1 | Notification Cron/dispatcher | Staging SELECT-only readiness: pg_cron false, pg_net false, dispatch key false, 0 device tokens, 0 queued/sent notifications. Function absent. | Deploy audited dispatcher after project allowlists and secrets exist; install one reviewed staging schedule; test only synthetic recipient/device. |
| P1 | Native cart persistence | Add/quantity/remove UI works; relaunch showed chooser between two similarly named apps, so restoration is unverified. | Inspect exact installed application IDs/intent filters read-only; relaunch correct Stage 1 app and verify restored cart and account isolation. |
| P1 | Dependency advisories | Fresh npm audit: 16 moderate / 0 high / 0 critical; omit-dev audit: 3 moderate. Affected dependency lines lack verified compatible patch. | Monitor upstream fixes and assess Expo/minimatch/Firebase CLI paths; update only with compatibility tests. |
| P1 | Backup/PITR and recovery | No current backup/PITR evidence or isolated restore test. | Confirm project settings and run isolated non-production restore rehearsal. No production restore. |
| P1 | Deployed source provenance | Historical frontend/functions Git SHAs remain unknown. | Capture future deployment manifests and hosting IDs; do not infer from function version alone. |
| P2 | Provider / UI performance | Not measured this turn; no production-like workload test. | Profile after end-to-end staging route becomes available. |

## Completed local safeguards

- Staging notification guard is committed at `05cf38c`; it pins the staging project, requires staging Firebase project consistency, and requires both synthetic UID and device-token hash allowlists.
- Seven notification isolation tests pass; no deploy or notification send occurred.
- Test baseline: app/backend 337 passed, 3 skipped; Functions 116 passed. Lint/types/build passed.
