# Staging / production comparison

Observed December 5, 2026 through read-only Supabase CLI queries. Evidence: docs/day2-hosted-verification.json. No hosted writes, migration deployment, data copy or production promotion occurred.

| Area | Staging wfjsjsmbesykvvbcsqft | Production cxqulxxpaorglpwowaoq |
|---|---|---|
| Project status | ACTIVE_HEALTHY | ACTIVE_HEALTHY |
| Public tables / RLS | 14 / 14 enabled | 14 / 14 enabled |
| Private app tables / RLS | 26 / 26 enabled | 24 / 24 enabled |
| Shops | 1 | 1 |
| Menu items | 0 | 122 |
| Accounts (application accounts, not Auth users) | 1 | 4 |
| Orders | 0 | 2 |
| Recorded included migrations | 20; through 20261204000100 | 19; through 20261202000400 |
| desii_provision_identity RPC | Present | Absent |
| Identity helper hash | dba5588dd81b640ea4ccfe07b5be2d5c | 16c224f093075b2a6ea1405f8091a702 |
| Edge functions | desii-send-sms v5; desii-widget-auth v9 | desii-firebase-auth v8; desii-razorpay v7; desii-notification-dispatch v7 |
| Frontend deployed commit | Unknown: no verified hosting URL/artifact revision | Unknown: no verified hosting URL/artifact revision |
| Edge Function source Git commit | Unknown; platform version numbers are not Git SHAs | Unknown; platform version numbers are not Git SHAs |

All 19 included production migration versions appear in staging. Staging additionally records the earlier phone-identity migration 20261204000100. COD was filtered out of this comparison and its file/state was not inspected. Separate email-identity SQL exists locally; no claim that it is deployed. Neither project has the prepared email identity version in the queried migration ledger. Ledger absence alone cannot rule out manually applied SQL; function hash/RPC results above are the observed facts.

## Day 2 location and promotion eligibility

The history paging, staging launcher, Metro override, lint/test fixes and export credential guard were edited and tested locally. No deploy command was executed in Day 2; there is no evidence of these new revisions in a hosted frontend. History queries are frontend repository code and require no new SQL migration. Do not infer that production already has these changes from deployed function version numbers.

Eligible for review/cherry-pick: local test resolver/fixtures, lint setup, environment override, timestamp-cycle fix, history paging and production-export safety guard. None is authorized for immediate production deployment because the complete source baseline is not committed, deployed revisions cannot be mapped to Git SHAs, and real paid order/device/role acceptance is incomplete. Auth/identity changes are explicitly excluded from promotion.

## Staging blockers verified now

- No menu items; a public catalog is needed for order testing. Do not copy production customer/payment data. Approve an intentional staging-only catalog seed/provisioning plan.
- Razorpay and notification dispatcher are absent from staging function inventory. Their source/secrets and Cron need an approved staging deployment/configuration task.
- No authorized active email sessions were provided; auth modifications and OTP delivery are deferred to Day 6. Existing phone-based identity baseline does not establish email RLS acceptance.
- Cron query was unavailable (no schedule success is claimed). Physical phone is unauthorized; emulator runtime reaches entry screen but protected flows remain unverified.

## Deployment procedure — after acceptance and explicit approval

1. Preserve the current workspace. Assemble a reviewed source baseline in a separate checkout; do not release directly from this dirty workspace. Record its Git SHA, lockfile and artifact hashes.
2. Inventory the hosting platform and current frontend artifact/commit, download or retain its rollback artifact. Record hosted function versions above, export schema and take a protected production database backup before any future database work.
3. Confirm exact environment/project and release signing. Run npm ci, npm run lint, npm run typecheck, npm --prefix functions run typecheck, npm run test:all and npm --prefix functions test. Tests must not require live credentials by default.
4. Apply only individually approved staging operations; never supabase db push with all pending migrations. Do not apply COD. Configure only staging provider secrets through secure server settings. Verify staging catalog, roles, payment/notification and device workflows with real evidence.
5. Build the immutable approved artifact, record backend/schema compatibility and deployment manifest with project ref + Git SHA. Request production approval for that exact manifest before changing traffic, hosted functions or production settings.
6. Deploy only approved components and run read-only health probes plus approved smoke tests. Keep live payments disabled without separate approval.

## Rollback procedure

No database rollback is needed for Day 2: it did not alter hosted data/schema. For a future frontend promotion, redeploy the retained previous artifact and restore its environment selection; preserve user records. Roll back functions only to retained prior compatible versions/source manifests. Do not run git reset on the user's workspace. Database rollback requires the separately reviewed reverse migration or protected backup/restore plan; never import staging records into production. A recoverable production release is blocked until the current frontend revision/artifact is identified.

## Day 3 comparison and mutations

Read-only detailed metadata is in docs/day3-hosted-comparison.json. Staging was explicitly mutated only by the verified-contact staff operation and synthetic seed. Migration 20261205000300_verified_staff_contact was recorded in staging; no production migration executed. Staging now contains 8 synthetic menu items, 2 shops, 5 app accounts and 0 orders. Production remains 122 menu items, 1 shop, 4 app accounts and 2 orders. RLS remains enabled on 40 staging and 38 production app tables; both targets have zero storage buckets. Existing helper functions still differ; no login migration occurred.

Frontend deployment Git SHAs remain UNKNOWN. Local main/repair/feature refs and lack of release tags do not prove a deployed revision; Edge Function version metadata is not a Git SHA. Future clean-tree artifact manifests can be created with scripts/release-manifest.mjs; no past provenance is invented. Missing hosting/EAS deployment IDs and an unreviewed full source baseline block promotion. Staging business functions for Razorpay/notification remain absent and are scheduled for Day 5.

Candidate changes for later promotion review: targeted dependency patches, synthetic seed tooling (never production fixture data), verified-contact staff SQL only after full authenticated staging acceptance, release provenance tooling and workflow docs. No candidate is currently approved for production. Remaining tar high risk and identity/API/device acceptance gates stay open.


## Day 3 final verification — December 5, 2026 (authoritative update)

Latest aggregate evidence: docs/day3-hosted-comparison.json and docs/day3-final-staging-checks.json.

| Area | Staging | Production |
|---|---|---|
| Project | wfjsjsmbesykvvbcsqft | cxqulxxpaorglpwowaoq |
| Application tables / RLS | 40 / 40 | 38 / 38 |
| Included recorded migrations | 21 | 19 |
| Shops / menu / app accounts / orders | 2 / 8 / 5 / 0 | 1 / 122 / 4 / 2 |
| Extra included migrations | 20261204000100, 20261205000300 | Neither observed in ledger |
| Edge versions | send-sms v5, widget-auth v9 | firebase-auth v8, razorpay v7, notification-dispatch v7 |
| Storage buckets | 0 | 0 |
| Frontend deployed source revision | Unknown | Unknown |
| Function Git revision | Unknown; platform version is not Git SHA | Unknown; platform version is not Git SHA |
| Current new Android | stage3-a476f524, com.desi.app.stage1, debug development APK installed on two devices | No new production build/deployment |

Only four fixture application accounts were added during earlier Day 3 seeding; staging's fifth account pre-existed. Do not call all five synthetic users or Supabase Auth sessions. No production personal/payment data copied. Both staging shops retain accepts_orders=false and delivery_enabled=false. No flag mutation in this batch.

Cataloged columns, constraints, indexes, policies, triggers, database function hashes and migration versions are captured in aggregate evidence. They are not identical environments: identity/staff helper differences are intentional staging-only work awaiting real JWT compatibility tests. No pending migration batch applied. COD excluded without inspection or execution.

Firebase Functions deployed inventory could not be refreshed: local CLI requires sign-in. No authentication attempt was made. Existing Firebase source is historical integration context, not a new implementation. Historical hosting Git provenance remains unknown; no verified release API/URL/artifact mapping was available. EAS projectId is absent; version 1.0.0/code 1 alone cannot prove source provenance. Secrets and provider acceptance are not inferred from active function versions.

## Day 3 continuation comparison — December 5, 2026

Latest aggregate evidence is in DAY_3_CONTINUATION_REPORT.md. Staging has 41 application tables, 22 recorded migrations, 8 menu rows and 0 orders; production has 38, 19, 122 and 2. Each has 14/14 public tables with RLS enabled and 14 public policies. Constraints/indexes/triggers/functions were compared. Staging has three additional migration entries. Razorpay and notification-dispatch Functions remain absent from staging.

The current three staging-only versions are 20261204000100, 20261205000300, and 20261205000400. The older docs/day3-hosted-comparison.json snapshot predates the last entry; use docs/day3-continuation-database-comparison.json for the latest aggregate. No migration batch was applied during this continuation.

Only synthetic staging qa3-restaurant was enabled for controlled quote testing, with the user-provided coordinates, 3 km radius, ₹200 minimum and free delivery. The separate staging shop remains disabled; production was not changed. Six hosted quote checks passed without creating orders or payments. Historical deployed frontend and Function Git revisions remain unknown. No production promotion is eligible.

## December 6 deployed metadata refresh

| Surface | Staging (`wfjsjsmbesykvvbcsqft`) | Production (`cxqulxxpaorglpwowaoq`) |
|---|---|---|
| Recorded migrations | 22; staging-only `20261204000100`, `20261205000300`, `20261205000400` | 19; the three staging-only migrations are absent |
| Functions | `desii-send-sms` v5 (digest `ab35c46dee67…`); `desii-widget-auth` v9 (`c1f25c09d1db…`); Razorpay is not deployed | `desii-notification-dispatch` v7 (`b11eb502fbb6…`); `desii-firebase-auth` v8 (`ff290e340a96…`); `desii-razorpay` v7 (`8db0bbd8cf69…`) |
| Physical backup list | 0 available | 0 available |
| PITR | Disabled in the recorded project backup configuration | Disabled in the recorded project backup configuration |

Supabase’s current function metadata provides deployment version and an `ezbr_sha256` build digest, but no Git commit field; neither deployed Git SHA can be verified or matched to this workspace. The Expo app configuration has no EAS project ID, update URL/channel, or runtime version, so a deployed frontend artifact revision cannot be tied to a Git source revision either. Staging and production remain separate projects. COD version `20261202000500` remains local-only/unapplied in both projects and was not inspected, changed or executed. No production changes or deployment occurred.


## Day 4 continuation — December 6, 2026 (IST)

No production request, write, deploy or credential change occurred in this continuation. Staging-only demo/non-demo web exports and a local Stage 1 debug APK were produced; no hosted staging function deployment was made. Historical deployed frontend/function Git SHAs remain unknown, so staging-to-production source equivalence and promotion eligibility remain unproven. Staging payment function is absent; production status is unchanged.

## Day 4 continuation — December 7, 2026

No staging deployment or production operation occurred. Staging-only Supabase function/secret inventory could not complete (`TransportError`), and emulator requests could not resolve the staging hostname. No new component or migration is eligible for promotion. Historical deployed source revisions remain unknown; do not infer revisions from local Git HEAD or function versions. Production remains untouched and NO-GO.

## Deployment/inventory update — 7 December 2026 (IST)

Read-only staging Supabase inventory shows active functions `desii-widget-auth` v9 and `desii-send-sms` v5; no staging `desii-razorpay` or notification dispatcher. Required staging Razorpay and FCM isolation secrets are absent (only names checked, no values read). Production was not contacted or changed. No source SHA provenance was available for deployed functions. The local staging notification isolation change is checkpointed at `05cf38c` and has not been deployed. COD migration remains local-only/unapplied per prior migration inventory. Current production equivalence is not established; no promotion is approved.

## Day 5 inventory — 7 December 2026

Staging Supabase inventory confirms only `desii-widget-auth` v9 and `desii-send-sms` v5 active; payment and notification dispatcher absent. No production inventory or endpoint was accessed in this continuation. Read-only staging migration ledger leaves COD 20261202000500 local-only/unapplied. Host Auth health passed. No source revision matching deployed function versions is known; `05cf38c` is local notification-isolation source and not deployed.
# Release-gate refresh — 9 December 2026

No source, schema, function or traffic was deployed to production. Read-only Supabase CLI operations explicitly targeted staging `wfjsjsmbesykvvbcsqft`; the Razorpay dashboard was in Test Mode. The 183-entry worktree remains uncommitted, and deployed source provenance is still not newly established. Production stays **NO-GO**.

9 Dec follow-up: current Supabase CLI inventory failed with `TransportError` and direct staging DNS failed. Deployed source/provenance was not refreshed; no environment or database changed.

9 Dec verification recheck: current Supabase CLI inventory returned `TransportError`, and direct staging DNS resolution failed. Thus this session did not refresh deployed staging function inventory or production comparison. No deployment or data change occurred; provenance uncertainty remains.

## Final blocker follow-up — 9 December 2026

No staging or production deployment was performed. Local changes include staging demo error classification and tests, but no revised APK or hosted function/schema rollout. Current source provenance for hosted environments remains unknown. The Day 5 review identified demo-auth UI bundled through a shared application entrypoint as a production release concern; this requires a separately reviewed environment-specific entrypoint before any production release. Production remains NO-GO.
