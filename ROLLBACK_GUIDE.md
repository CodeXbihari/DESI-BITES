# Rollback guide

No production mutation occurred in Day 3. Production schema/data/functions need no rollback from this work.

Before any future promotion, retain the last known good immutable frontend/APK/function artifact and source/deployment manifests, protected database backup, RLS/grant inventory and migration file hashes. Deployed frontend revisions are still unknown, so release rollback readiness is incomplete.

For staging staff SQL, use the reviewed prior desii_edit_staff and desii_delivery_team function definitions from the source baseline only if they match the pre-change hosted hashes/definitions. Restore functions in one staging transaction after separately reviewing the exact reverse operation. Do not drop the private email column, rewrite identity maps or delete users to reverse the grant change. Legacy phone behavior remains supported by the new implementation.

The synthetic seed is namespaced qa3-* and idempotent. Leave fixtures in staging for repeatable QA; no automatic cleanup/delete command is provided. Any future cleanup must target only seed-owned records in reverse FK order after checking that test orders do not reference them. Never delete existing shop/customer/order records or copy staging data into production.

Dependency rollback requires reviewing package.json and package-lock.json together and rerunning checks in an isolated checkout; reverting security patches reopens known advisories and is not a release-safe default. Use no force push/reset of the user's workspace.

The SQL role-isolation test wraps all temporary writes in a transaction ending ROLLBACK. A CLI/test failure must not be retried as an unrestricted production query. No login or MSG91 rollback is needed because neither was modified.
