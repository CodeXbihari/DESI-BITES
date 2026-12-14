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

## Backup and isolated restore status — December 6, 2026

`supabase backups list` returned **zero physical backups** for both staging and production. PITR is disabled for both projects; a previously observed WAL-G-enabled flag does not provide a listed, restorable backup. No production restore or restore rehearsal was run. Treat the current recovery posture as unverified and not release-ready.

### Safe restore-verification procedure (not executed)

1. Before recovery testing, confirm the exact project/plan has a completed, available backup or PITR recovery point and that the intended target is a separately named isolated project—not the production or ordinary QA staging database.
2. Record source project reference, backup/recovery timestamp, schema/migration/function inventory, and aggregate row counts. Do not export customer/payment records into ordinary staging.
3. Restore into the isolated recovery project using Supabase’s “Restore to a New Project” workflow. For a PITR restore, choose the intended timestamp and review the confirmation carefully. Never send a restore command to the production project during rehearsal.
4. Before allowing external effects, review restored Cron jobs, webhooks, triggers, queues and Edge Function configuration. Supabase warns that restored jobs can resume; use a logical restore/controlled database copy when external extensions must be inspected or disabled before execution. Do not test with real payment or notification credentials.
5. Run schema/migration comparison, safe aggregate integrity checks, RLS policy checks, and application smoke tests against the isolated endpoint with synthetic identities. Confirm storage objects separately; database backups cover storage metadata, not object contents.
6. Save the restore evidence and destroy the isolated recovery project only after review and approval. Record the actual recovery-point timestamp and observed data loss window.

This is a procedure only; the prerequisite recovery point is currently absent, so no restore command was issued.


## Day 4 continuation restore status — December 6, 2026 (IST)

No backup or restore was performed. Existing project evidence reports no physical backups and PITR disabled for staging and production; recovery is not yet proven. Before any production migration, configure a recoverable backup/PITR tier, capture a project-specific backup, restore it to a separate isolated project, compare schema/data invariants, and record approval. Never rehearse against production or copy personal/payment data to staging. The local Stage 1 APK and web exports do not change hosted state.

## Day 4 continuation safeguards — December 7, 2026

No deployment, migration, credential change, payment, order, or notification occurred; there is no hosted change from this continuation to roll back. Local cart persistence is additive and UID-scoped; a future source rollback must be made from a reviewed clean checkpoint and must not remove earlier user work. Retain the prior debug APK and current local changes until a clean staging bundle and cart-session acceptance are reviewed. The existing production restore/runbook remains unchanged; do not restore into production.

## Recovery evidence update — 7 December 2026 (IST)

No backup, PITR setting, or restore rehearsal was performed in this continuation. Existing available evidence does not confirm backup/PITR readiness; no production restore or setting change occurred. Before release, verify backup/PITR status in each Supabase project and rehearse recovery into a separate isolated project, validating schema, RLS, Edge Functions, storage and synthetic checks before any traffic change. Preserve current project backups and the last known release manifest; the historical deployed Git SHA remains unknown. No destructive migration was run; COD remains untouched.

## Day 5 recovery status — 7 December 2026

No backup/PITR proof or isolated restore was available, and no restore was attempted. Preserve the no-change production state. Before promotion, verify backups in dashboard and restore to a separate isolated project. Current release manifest helper refuses dirty-tree artifact stamps; no deployment revision was invented.

## Final blocker follow-up — 9 December 2026

No database or hosted function change occurred. Local-only UI error classification is covered by three focused tests; to back it out, revert only the reviewed `src/staging/authError.ts`, `src/staging/demoLoginEntry.tsx` hunk, and `tests/stagingAuthError.test.mjs` after preserving the current worktree. No Git revert/reset was run. Do not deploy this change until the broader staging/production entrypoint isolation and release review is complete.
