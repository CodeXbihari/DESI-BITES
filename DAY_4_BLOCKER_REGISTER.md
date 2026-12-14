# Day 4 blocker register — December 7, 2026

**Status: Day 4 CONDITIONAL PASS; Day 5 NOT ELIGIBLE; production NO-GO.** This register supplements `DAY_4_IMPLEMENTATION_REPORT.md` and does not close prior unresolved issues.

| ID | Severity | State | Evidence and release impact | Next safe action |
|---|---|---|---|---|
| D4-01 | P0 | OPEN | Stage 1 Android launched from Metro but stopped at splash because Android could not resolve `wfjsjsmbesykvvbcsqft.supabase.co` (`UnknownHostException`). Cart/checkout device flow was not testable. | Restore emulator network/DNS, verify staging host resolution, relaunch and test without creating an order. |
| D4-02 | P0 | OPEN | Staging Supabase CLI function and secret inventories failed with transport errors. Payment function deployment/configuration cannot be verified. | Restore authenticated CLI network access; inspect names only; verify sandbox credentials server-side before any staging deploy. |
| D4-03 | P0 | OPEN | Hosted order creation was not attempted. Razorpay function availability is unverified in this continuation; COD remains excluded. Existing quote success is not an order. | Establish a supported, explicitly authorized staging order path after D4-02. Do not bypass payment or COD migrations. |
| D4-04 | P1 | OPEN | Notification dispatcher source has no synthetic-recipient/device allowlist and targets the production Firebase project ID. | Build/verify an isolated synthetic-only dispatcher and credentials before deployment. No messages sent. |
| D4-05 | P0 | OPEN | No physical backup/PITR evidence; no isolated restore rehearsal. | Configure approved staging backup, restore only into isolated staging recovery target, record counts and timings. Production remains untouched. |
| D4-06 | P1 | OPEN | Current `npm audit` could not reach npm registry. Latest available count remains 16 moderate / 0 high / 0 critical. | Retry with registry connectivity and inspect reachability; no force upgrades. |
| D4-07 | P1 | OPEN | Deployed staging/production source SHA provenance remains unknown. | Obtain platform release records and create manifests for future releases from a clean reviewed source tree. |
| D4-08 | P1 | OPEN | Cart snapshot implementation passed unit tests, but add/quantity/remove/relaunch is not device verified. | Verify on customer test session after D4-01 is resolved; confirm the quote is recalculated from server data. |
| D4-09 | P0 | OPEN | Owner, kitchen, delivery assignment/status, history and tracking lifecycle require a persisted staging order. None was created. | Continue only after an authorized order path is available. |

No production operation, payment, real order, notification, secret change, migration execution, or COD work was performed in this continuation.

## Authoritative blocker update — 7 December 2026 (IST)

| Blocker | Evidence/status | Next safe action |
| --- | --- | --- |
| Emulator relaunch selection | Android chooser lists “Desi Bites” and “Desi Bites — Emulator”; operator stopped. Cart add, quantity and removal work; restart restoration is unverified. | Inspect package IDs and intent filters read-only, then relaunch by exact staging package/deep link. |
| Razorpay sandbox hosted verification | Staging inventory has no `desii-razorpay`; required staging secrets are absent. No payment attempt. | Configure test-only staging secrets in Supabase secure secrets and deploy the named staging function only after review/authorization. |
| FCM staging safety | Local isolation guard/test implementation exists and passes; staging Firebase service account, project and allowlist secrets absent. No dispatch deployment/send. | Create separate staging Firebase project/app and configure scoped staging-only credentials and synthetic UID/device allowlists. |
| Order lifecycle | No approved hosted staging order flow executed. | Establish an approved synthetic order creation route that preserves payment validation and does not touch COD migration. |
| Dependency advisory freshness | npm registry TLS reset prevents refreshed audit. Last snapshot: 16 moderate / 0 high / 0 critical. | Restore registry TLS access; review advisories and transitive reachability before compatible updates. |
| Recovery and deployment provenance | No verified PITR/backup evidence or historical deployed source SHA; no restore/deploy performed. | Capture dashboard backup/PITR settings and add a signed release manifest to future promotions. |

Latest local tests: 337 app/backend passed, 3 skipped; 116 Functions passed. COD remains untouched and unapplied. Production remains NO-GO.

## Day 5 reassessment — 7 December 2026

Supabase host connectivity is restored/verified at the Auth health endpoint, but the emulator relaunch chooser still blocks cart persistence proof. Staging inventory now succeeds: payment and notification functions absent; notification cron/pg_net/dispatch secret/device tokens/queue absent. Current dependency audit is 16 moderate / 0 high / 0 critical. No hosted payment, push, order or lifecycle work was performed. See `DAY_5_BLOCKER_REGISTER.md` for full closure conditions.
