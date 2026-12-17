# Production promotion checklist — current status: blocked

Updated 17 December 2026 (IST). No production app release or store promotion has been performed.

## Recheck — 17 December 2026

The 7 December checklist below is historical. Production email OTP login, owner provisioning, and protected owner dashboard access were verified on the production-configured Android QA build; evidence is recorded in `docs/production-auth-live-verification-2026-12-17.md`. The ₹7/km delivery-pricing migration was applied to production on 17 December; deployment checks and its internal APK are recorded in `docs/production-delivery-pricing-live-rollout-2026-12-17.md`. The APK has not been submitted to Google Play. Production Razorpay live mode, backup/PITR recovery, and several staging acceptance checks remain unresolved. `productionReleaseApproved` remains false, and overall status remains **NO-GO**.

## Required before promotion

- [ ] Establish a clean, reviewed source baseline; the current worktree has pending changes.
- [ ] Resolve historical deployed source/artifact provenance or record a clearly defined new baseline.
- [ ] Produce a clean-tree release manifest with Git SHA, branch, project, artifact hash, migration/function versions and tests using `scripts/release-manifest.mjs`.
- [ ] Complete supported Supabase Auth migration with preserved identities/roles, real token refresh/logout, and actual RLS tests. Do not bundle staging demo auth.
- [ ] Deploy and verify an approved staging Razorpay sandbox function and payment/webhook/refund behavior before any production key use.
- [ ] Deploy and verify staging FCM with a separate Firebase project, test app, service account, synthetic recipient/device restrictions and Cron.
- [ ] Verify full staging order → owner kitchen → delivery assignment → pickup → completion → customer history/tracking, including Realtime and failure recovery.
- [ ] Resolve the ambiguous Android app chooser; verify cart persistence and account-switch isolation on a correctly identified Stage 1 app and physical Android device.
- [ ] Refresh/review dependency advisories and resolve critical/high exploitable issues; current audit has 16 moderate and zero high/critical, including 3 moderate in the omit-dev view.
- [ ] Confirm production backups/PITR and complete isolated restore rehearsal; retain rollback artifacts.
- [x] Confirm production shop coordinates, apply the distance-pricing migration, and verify its production function permissions and migration ledger entry.
- [ ] Confirm Mappls/navigation, FCM, payment, order and notification configuration in a release-signed Android build.
- [ ] Review database schema/migration compatibility; keep COD migration explicitly excluded until separately approved.
- [ ] Obtain explicit approval naming the exact production manifest, operations, smoke tests and rollback plan.

## Current exclusions and isolation

Production project is `cxqulxxpaorglpwowaoq`; staging is `wfjsjsmbesykvvbcsqft`. Only delivery quote pricing functions were changed for the 17 December rollout; COD migration `20261202000500` remains local-only/unapplied. The authentication verification above does not verify Razorpay live payments.
