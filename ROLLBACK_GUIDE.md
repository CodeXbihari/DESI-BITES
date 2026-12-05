# Rollback guide

No production mutation occurred in Day 3. Production schema/data/functions need no rollback from this work.

Before any future promotion, retain the last known good immutable frontend/APK/function artifact and source/deployment manifests, protected database backup, RLS/grant inventory and migration file hashes. Deployed frontend revisions are still unknown, so release rollback readiness is incomplete.

For staging staff SQL, use the reviewed prior desii_edit_staff and desii_delivery_team function definitions from the source baseline only if they match the pre-change hosted hashes/definitions. Restore functions in one staging transaction after separately reviewing the exact reverse operation. Do not drop the private email column, rewrite identity maps or delete users to reverse the grant change. Legacy phone behavior remains supported by the new implementation.

The synthetic seed is namespaced qa3-* and idempotent. Leave fixtures in staging for repeatable QA; no automatic cleanup/delete command is provided. Any future cleanup must target only seed-owned records in reverse FK order after checking that test orders do not reference them. Never delete existing shop/customer/order records or copy staging data into production.

Dependency rollback requires reviewing package.json and package-lock.json together and rerunning checks in an isolated checkout; reverting security patches reopens known advisories and is not a release-safe default. Use no force push/reset of the user's workspace.

The SQL role-isolation test wraps all temporary writes in a transaction ending ROLLBACK. A CLI/test failure must not be retried as an unrestricted production query. No login or MSG91 rollback is needed because neither was modified.


## Day 3 final verification — December 5, 2026 (authoritative update)

No production mutation occurred, so no rollback was executed or needed in this batch. This is a plan, not a verified restore.

Before any promotion: confirm backup/PITR availability for the exact production project, create a secured snapshot through approved tooling, record schema/migration/function versions and aggregate data counts, retain previous signed/frontend artifacts and exact deployable function sources, and restore a backup into an isolated recovery target. Do not copy personal data into ordinary staging. Verify restoration and application ownership without exposing records.

If a future frontend/function rollout regresses: stop promotion, restore the exact retained previous artifact/function revision and repeat read-only health/authorization checks. Function v8/v7/v7 labels alone are insufficient rollback sources. For staff SQL, preserve old function definitions and dependencies; do not drop identity maps or revert migrations destructively while records reference them. Prefer reviewed forward correction; require recovery-specific approval before data restoration. Never roll back by disabling RLS or exposing service-role credentials.

Staging fixtures can be removed only through the reviewed staging-only fixture cleanup operation after checking its current exact fixture set; do not delete arbitrary accounts or orders. No cleanup or COD operation run here. Backup restore rehearsal and source artifact recovery remain P0 blockers.
