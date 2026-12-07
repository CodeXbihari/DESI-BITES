# DESI-BITES — Day 5 blocker register

Updated 7 December 2026 (IST). Staging only. Production remains NO-GO.

| Priority | Blocker | Evidence | Safe closure condition |
| --- | --- | --- | --- |
| P0 | Hosted payment/order acceptance | Staging `desii-razorpay` v2 is active and the three Razorpay test secret names are present. `DESII_WEB_ORIGIN` is absent, key rotation is not confirmed, and Razorpay Test Mode dashboard webhook setup is pending. No provider API call or authenticated checkout has run. | Confirm test-key rotation without sharing secret values; configure the Test Mode webhook with the generated staging secret and supported events; set the exact staging web origin if needed; then complete sandbox payment, webhook, refund and order persistence verification. |
| P0 | Razorpay order-recovery idempotency fix | Updated source deployed as v2 from `eed9dc1`. Five regression tests pass; hosted auth/origin/HMAC probes pass. A real provider lost-response retry has not been exercised. | With rotated test credentials and a synthetic customer quote, simulate a lost provider response and verify receipt recovery without duplicate payment/order creation. |
| P1 | Deno runtime validation | Local Deno CLI is unavailable. Supabase remote bundler accepted and deployed the source as v2, and hosted requests executed successfully; no local `deno check` was run. | Use remote v2 runtime results as current evidence; run a local Deno check if the supported runtime becomes available. |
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

## Status update — 7 December 2026, after provider connectivity test

- Razorpay API connectivity and staging test-order creation are now verified. A ₹240 INR order is pending on one synthetic quote; same-quote retry returned the same provider order. This supersedes the earlier “no provider API request” wording above. No payment is captured and no application order exists.
- The unpaid-order guard is verified: order confirmation rejected the pending intent with `23514`; no customer order was returned. Owner payment ledger allowed the synthetic owner and denied the synthetic customer (403). Invalid payment signature was rejected (401).
- Still P0: complete app checkout with a successful sandbox payment; capture failure/cancellation results; configure and observe a genuine Test Mode webhook; verify reconciliation, duplicate delivery, refund and order persistence; then verify kitchen and delivery transitions. Dashboard setup and the authenticated Android customer flow remain blocked.
- The emulator displayed a local Expo “Connection is not secure” warning during customer account switch; no bypass was attempted. Native cart persistence and checkout UI are unverified.
- Latest checks: app/backend 342 passed, 0 failed, 3 skipped; Functions 116 passed, 0 failed; ESLint, app/Functions typechecks, staging guard and Android Stage 1 assembly passed.
