# Reviewed deployment workflow

Development → isolated staging → automated tests → manual acceptance → exact artifact approval → production → production smoke tests. Production remains NO-GO.

1. Preserve earlier workspace edits; review and commit a reproducible baseline in a separate checkout. Never reset/discard the user's working directory. Current dirty workspace cannot produce a release stamp.
2. Run npm ci, npm run lint, npm run typecheck, npm --prefix functions run typecheck, npm run test:all, npm --prefix functions test, web export and npm audit. Review remaining tar high risk rather than forcing upgrades.
3. Generate a future artifact manifest using `node scripts/release-manifest.mjs staging <artifact-directory>/release.json`. This requires a clean tree, records Git SHA/branch, target project and lockfile hash, and never sets production approval. Retain the manifest alongside immutable frontend/APK artifacts. Run it with production selection only for a separately approved release artifact; generating metadata never authorizes deployment.
4. Deploy only the reviewed staging artifacts/functions and individually selected migrations. Record platform deployment IDs, source/artifact SHA and migration file hashes in RELEASE_TRACKER.md. Never use db push while excluded/pending migrations exist. COD is excluded.
5. Execute actual customer/owner/agent, payment, notification and device checks on staging; resolve all applicable critical gates. Keep secret values server-side and environment-specific. Do not copy customer/payment data across environments.
6. Request explicit production approval naming the exact manifest, components, database operations, smoke tests and rollback artifacts. No production deployment command is part of this automated script.
7. After approved promotion, record platform IDs and read-only health checks plus separately approved transactional smoke checks. Roll back if acceptance fails.

## Staging fixture operations (already executed on Day 3)

Preview: `node scripts/day3-staging-operation.mjs seed wfjsjsmbesykvvbcsqft`

Apply synthetic fixtures: `node scripts/day3-staging-operation.mjs seed wfjsjsmbesykvvbcsqft --apply-staging`

Apply staff SQL: `node scripts/day3-staging-operation.mjs staff wfjsjsmbesykvvbcsqft --apply-staging`

Only the hardcoded staging reference is accepted; the target must contain the staging shop. Seed repeated successfully without duplicate rows. Expected fixture totals: four app account/profile records, two addresses, two synthetic memberships, two categories and eight items distributed across two shops (one existing shop, one synthetic restaurant). Existing records and shop flags remain intact. No Auth identity, password, confirmation, token, order or payment is fabricated. These fixture accounts need controlled verified sign-in linkage in Day 6 before end-to-end use.

Unknown historical frontend Git revisions cannot be retroactively invented. Obtain hosting URLs/deployment logs and map old artifacts before production promotion. Future release.json stamping addresses future provenance but cannot prove past deployment origins.


## Day 3 final verification — December 5, 2026 (authoritative update)

Release manifest invocation: `node /absolute/reviewed/scripts/release-manifest.mjs staging /new/output.json /path/to/evidence.json`, executed from the clean artifact source checkout. Optional evidence keys: buildIdentifier, artifactPath, migrationVersions, functionVersions, testResults, deploymentTimestamp. Git/lock/artifact hashes are computed; test and deployment metadata are supplied evidence, not automatically verified. Existing output and dirty source are rejected. A manifest is provenance, not deployment approval.

The current staging manifest has deploymentTimestamp=null because no hosted deployment occurred. Device installation is documented separately. Current snapshot used shared audited node_modules and Gradle caches; a clean npm ci / independent build reproduction remains a release task.

Promotion sequence: (1) review exact source excluding unfinished auth, (2) clear all security, real JWT/device/provider gates, (3) recover historical production revision/rollback artifact and verify backup restoration, (4) generate immutable production-specific artifact/manifest, (5) validate exact individually approved migrations and compatibility, (6) execute only approved components against explicit production ref, (7) read-only health/data/version and authorized role smoke checks, (8) monitor and roll back on critical regressions. Never use blanket pending db push, stage seed, force upgrades or debug signing for production. Current conditional deployment authorization cannot be exercised while gates remain unresolved.

## Day 5 evidence gate — 7 December 2026

Current release manifest remains blocked because the workspace is dirty. Supabase CLI verified staging inventory only; `desii-razorpay` and notification dispatcher are not deployed. The Stage 1 build is debug/development. No deploy was run. Follow the existing named-function/single-operation staging review flow only after credentials and isolated Firebase setup exist; never use an all-pending-migrations command while COD is excluded.
