# Day 3 dependency security report

History: the initial audit found 41 affected entries (26 high and 1 critical); after the first targeted patches, 18 remained (17 moderate and 1 high). The current December 6 audit is **16 moderate, 0 high, 0 critical**. These are package/advisory entries, not independent demonstrated exploits. Production remains NO-GO while the remaining dependency and release gates are unresolved.

## Changes and compatibility

- cross-spawn 7.1.0 → 7.1.1: existing override updated by one patch. Primary advisory https://github.com/advisories/GHSA-w3gc-668g-rf8f.
- websocket-driver 0.7.5 → 0.8.3: parent faye-websocket declares >=0.5.1, so updated within declared range. Primary advisory https://github.com/advisories/GHSA-mxfr-rg9v-vp3c (and audit's other driver advisories).
- ws 7.5.13 → 7.5.14: existing v7 patch line retained. https://github.com/advisories/GHSA-37g9-w4hg-h9qr.
- tar 7.5.23 → 7.5.24: parent firebase-tools/node-gyp v7 ranges retained. Some advisories require >=8.0.2, outside those ranges. No forced major override or Expo downgrade was applied.

Four targeted package families changed along with websocket-extensions and the nested ws patch (six lockfile entries); Expo, React Native, Firebase and Supabase direct versions were preserved. Compatibility evidence: all 283 local app/backend tests and 116 Functions tests passed; ESLint, both typechecks and web export passed. Native rebuild, Windows command-injection reproduction and every provider protocol were not tested; green unit tests are not a universal compatibility proof.

## Every original high/critical entry

Installed/affected versions are the audit baseline. Exact affected ranges and advisory source IDs are in docs/day3-dependency-evidence.json. “Not reported” means the current audit no longer flags that package entry; it is not a security guarantee.

| Package | Severity | Before | After | Relationship | Scope | Reachability assessment | Status |
|---|---|---|---|---|---|---|---|
| @expo/cli | high | 58.1.23 | 58.1.23 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/image-utils, @expo/metro-config, @expo/osascript, @expo/package-manager, @expo/prebuild-config, @expo/spawn-async, @react-native/dev-middleware; no independent exploit proven. | Not reported after targeted patches |
| @expo/fingerprint | high | 0.22.0 | 0.22.0 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/spawn-async, minimatch; no independent exploit proven. | OPEN |
| @expo/image-utils | high | 0.12.7 | 0.12.7 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/spawn-async; no independent exploit proven. | Not reported after targeted patches |
| @expo/metro-config | high | 58.0.25 | 58.0.25 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/spawn-async; no independent exploit proven. | Not reported after targeted patches |
| @expo/osascript | high | 2.8.1 | 2.8.1 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/spawn-async; no independent exploit proven. | Not reported after targeted patches |
| @expo/package-manager | high | 1.14.2 | 1.14.2 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/spawn-async; no independent exploit proven. | Not reported after targeted patches |
| @expo/prebuild-config | high | 58.0.21 | 58.0.21 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/image-utils, expo-modules-autolinking; no independent exploit proven. | Not reported after targeted patches |
| @expo/spawn-async | high | 1.8.0 | 1.8.0 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via cross-spawn; no independent exploit proven. | Not reported after targeted patches |
| @modelcontextprotocol/sdk | high | 1.32.2 | 1.32.2 | transitive | Development/build tools | Propagated advisory via cross-spawn; no independent exploit proven. | Not reported after targeted patches |
| @react-native/community-cli-plugin | high | 0.88.1 | 0.88.1 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @react-native/dev-middleware; no independent exploit proven. | Not reported after targeted patches |
| @react-native/debugger-shell | high | 0.88.1 | 0.88.1 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via cross-spawn; no independent exploit proven. | Not reported after targeted patches |
| @react-native/dev-middleware | high | 0.88.1 | 0.88.1 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @react-native/debugger-shell; no independent exploit proven. | Not reported after targeted patches |
| @react-native/virtualized-lists | high | 0.88.1 | 0.88.1 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via react-native; no independent exploit proven. | Not reported after targeted patches |
| cross-env | high | 7.0.3 | 7.0.3 | transitive | Development/build tools | Propagated advisory via cross-spawn; no independent exploit proven. | Not reported after targeted patches |
| cross-spawn | high | 7.1.0 | 7.1.1 | transitive | Runtime dependency graph; active bundle reachability not proved | Windows shell command parsing with attacker-controlled executable; Mac path not demonstrated. Patched globally. | Not reported after targeted patches |
| eslint | high | 10.16.0 | 10.16.0 | direct | Development/build tools | Propagated advisory via cross-spawn; no independent exploit proven. | Not reported after targeted patches |
| expo | high | 58.1.1 | 58.1.1 | direct | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/cli, @expo/fingerprint, @expo/metro-config, expo-asset, expo-modules-autolinking; no independent exploit proven. | OPEN |
| expo-asset | high | 58.0.21 | 58.0.21 | direct | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/image-utils; no independent exploit proven. | Not reported after targeted patches |
| expo-location | high | 58.0.24 | 58.0.24 | direct | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/image-utils; no independent exploit proven. | Not reported after targeted patches |
| expo-modules-autolinking | high | 58.1.0 | 58.1.0 | transitive | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/spawn-async; no independent exploit proven. | Not reported after targeted patches |
| expo-splash-screen | high | 58.0.15 | 58.0.15 | direct | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @expo/image-utils; no independent exploit proven. | Not reported after targeted patches |
| firebase-tools | high | 15.36.0 | 15.36.0 | direct | Development/build tools | Propagated advisory via @google-cloud/pubsub, archiver, cross-env, cross-spawn, exegesis, gaxios, glob; no independent exploit proven. | OPEN |
| foreground-child | high | 3.3.1 | 3.3.1 | transitive | Development/build tools | Propagated advisory via cross-spawn; no independent exploit proven. | Not reported after targeted patches |
| react-native | high | 0.88.1 | 0.88.1 | direct | Runtime dependency graph; active bundle reachability not proved | Propagated advisory via @react-native/community-cli-plugin, @react-native/virtualized-lists; no independent exploit proven. | Not reported after targeted patches |
| tar | high | 7.5.23 | 7.5.24 | transitive | Development/build tools | Archive extraction in firebase-tools/node-gyp; untrusted archive contents can affect build host. Patched v7 remains affected by advisories requiring v8; OPEN. | OPEN |
| websocket-driver | critical | 0.7.5 | 0.8.3 | transitive | Runtime dependency graph; active bundle reachability not proved | Firebase database/faye WebSocket dependency, no direct active app import; crafted network frames require reachable WebSocket endpoint. Patched within parent >=0.5.1 range. | Not reported after targeted patches |
| ws | high | 7.5.13 | 7.5.14 | transitive | Runtime dependency graph; active bundle reachability not proved | Network peer can flood automatic pong responses; dev tooling/server path. Patched on existing v7 line. | Not reported after targeted patches |

## Open risk and mitigation

The remaining tar high advisory requires archive extraction reachability assessment and an upstream compatible parent update or independently validated v8 migration. Treat build inputs/downloaded archives as untrusted; use an isolated build account, authenticated registries and pinned lockfile/integrity. Do not expose development servers publicly. These measures reduce risk but do not close the advisory. Moderate advisories are retained in the evidence file for further triage. Do not run npm audit fix --force or accept suggested Expo downgrades.

No login/provider/OTP implementation changed. No production deployment performed. Day 3 is conditional; the security gate remains open.

## Exact resolved version delta

- `node_modules/cross-spawn`: 7.1.0 → 7.1.1
- `node_modules/firebase-tools/node_modules/ws`: 8.23.0 → 8.23.1
- `node_modules/tar`: 7.5.23 → 7.5.24
- `node_modules/websocket-driver`: 0.7.5 → 0.8.3
- `node_modules/websocket-extensions`: 0.1.4 → 0.3.0
- `node_modules/ws`: 7.5.13 → 7.5.14

Additional compatibility evidence: scripts/verify-websocket-compatibility.mjs passed a loopback ws ↔ faye/websocket-driver echo using the patched websocket-extensions dependency. No provider/user connection was made.

## Final Day 3 security follow-up

Fresh audit: **0 critical, 0 high, 16 moderate**. Tar 7.5.24 was deliberately overridden to 8.0.2 after inspecting firebase-tools' tar.create and node-gyp's tar.extract callsites. Tar v8 requires Node >=22; project runtime baseline >=24.12 satisfies that requirement. A new gzip/create/filtered strip-one header extraction test passed; parent callback/filter shapes remain usable. The full regression suites and web export passed. This is a reviewed major dependency override, not npm audit fix --force. Native build evidence and remaining moderate risk are recorded separately; no live Firebase deployment was attempted.

Terser updated 5.51.2 → 5.51.4 within v5, resolving its moderate entry. Three nested gaxios v8 copies updated 8.3.2 → 8.3.3 within their declared ranges. Direct Expo/React Native/Firebase/Supabase versions remain unchanged. No SDK downgrade occurred.

### Every previous moderate entry

| Entry | Installed after update | Affected range before | Status | Reachability / compatibility decision |
|---|---|---|---|---|
| @expo/fingerprint | 0.22.0 | >=0.11.12-canary-20250303-4dba60e | OPEN | Propagated through minimatch. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| @google-cloud/pubsub | 5.3.1 | 5.1.0 - 6.0.0 | OPEN | Propagated through @opentelemetry/core. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| @opentelemetry/core | 1.30.1 | <2.8.0 | OPEN | Telemetry context/export processing via Firebase CLI Pub/Sub. Patched major >=2.8.0 outside v1 parent range; API major migration not forced. |
| archiver | 7.0.1 | 7.0.0 - 7.0.1 | OPEN | Propagated through archiver-utils, zip-stream. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| archiver-utils | 5.0.2 | >=5.0.1 | OPEN | Propagated through glob. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| exegesis | 4.3.0 | >=4.1.2 | OPEN | Propagated through glob. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| expo | 58.1.1 | >=53.0.0-canary-20241211-61c49bd | OPEN | Propagated through @expo/fingerprint. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| firebase-tools | 15.36.0 | >=13.11.3 | OPEN | Propagated through @google-cloud/pubsub, archiver, exegesis, gaxios, glob. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| gaxios | 6.7.1, 7.1.3 | 6.4.0 - 6.7.1 || 7.1.3 | OPEN | Propagated through rimraf, uuid. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| gcp-metadata | 8.1.4 | 8.1.3 - 8.1.4 | OPEN | Propagated through gaxios. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| glob | 10.5.0 | <=14.0.5 | OPEN | Glob matching in build/archive/CLI tools; pathological patterns can consume resources. Current parent major ranges do not accept patched glob >14.0.5. |
| google-gax | 5.0.8 | 5.0.5 - 5.0.8 | OPEN | Propagated through rimraf. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| minimatch | 10.2.6, 9.0.9 | 7.0.0 - 11.0.7 | OPEN | Pattern matching through fingerprint/glob; crafted patterns may trigger ReDoS. Fix >11.0.7 crosses current v9/v10 parent majors. |
| rimraf | 5.0.10 | 4.2.0 - 6.1.1 | OPEN | Propagated through glob. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |
| terser | 5.51.4 | 5.0.0 - 5.51.2 | Resolved by patch | Patched within v5 to 5.51.4; advisory no longer reported. Export/regression passed. |
| uuid | 9.0.1 | <11.1.1 | OPEN | Legacy gaxios tooling path. Fix >=11.1.1 crosses v9 range; replace via compatible upstream parent update, not global API override. |
| zip-stream | 6.0.1 | 6.0.0 - 6.0.1 | OPEN | Propagated through archiver-utils. Identified tooling/server dependency path; final shipped bundle reachability has not been fully demonstrated. |

The 16 remaining entries are not 16 independent vulnerabilities; many propagate from glob/minimatch, uuid or OpenTelemetry. They remain recorded and require upstream-compatible remedies or an explicit evidence-based release risk decision. Build tools can process untrusted archives/patterns and run with developer privileges; they are not automatically harmless because they are outside application business logic. Restrict build inputs to trusted locked dependencies and keep dev servers off public networks. No material risk is accepted merely by this report. Production eligibility also remains blocked by authenticated acceptance, provenance and recovery gaps.

Evidence: docs/day3-final-dependency-evidence.json. Primary tar advisory: https://github.com/advisories/GHSA-7c32-79xj-j3jp. Exact package changes are in package-lock.json. Full new archive compatibility test is tests/archiveCompatibility.test.mjs.

## Final audit and reachability update — December 6, 2026

Fresh read-only `npm audit --json` on the current lockfile reported **16 total moderate package findings; 0 high, 0 critical, 0 low**. The package nodes are: `@expo/fingerprint`, `@google-cloud/pubsub`, `@opentelemetry/core`, `archiver`, `archiver-utils`, `exegesis`, `expo`, `firebase-tools`, `gaxios`, `gcp-metadata`, `glob`, `google-gax`, `minimatch`, `rimraf`, `uuid`, and `zip-stream`.

`npm explain` places the Google/Firebase CLI, archive, glob/minimatch, UUID, gaxios, and OpenTelemetry paths under developer/build tooling (`firebase-tools` and its transitive graph). The Expo/fingerprint entries are in the Expo SDK/development tool graph; that path is installed in the project, but vulnerable-code reachability from the shipped app bundle has not been proved. None of these results proves “safe” or “not exploitable”; archive and pattern-processing build inputs still need trusted-source controls. The archive regression test passed in the full suite. No dependency change or force update was performed during this final verification.


## Day 4 refresh status — December 6, 2026 (IST)

A live `npm audit` refresh could not connect to `registry.npmjs.org` (`ENOTFOUND`). Offline mode returned no advisory dataset and is not evidence of zero vulnerabilities. Retain the last available advisory inventory: 16 moderate, 0 high, 0 critical; count not freshly verified. Do not force-upgrade packages. Retry audit when registry DNS/network is available and assess reachability for every moderate entry.

## Day 4 continuation — December 7, 2026

`npm audit --json` was retried; the registry lookup failed with `getaddrinfo ENOTFOUND registry.npmjs.org`. No fresh advisory data was returned and no dependency was changed. The last available report remains **16 moderate, 0 high, 0 critical**. Do not treat this as a current registry-backed audit. No force update was run. Re-run when registry access is restored and assess whether advisories are reachable in shipped runtime versus development/build tooling.

## Audit freshness update — 7 December 2026 (IST)

A fresh `npm audit` could not complete: registry DNS could resolve in direct host diagnostics, but TLS to `registry.npmjs.org` reset the connection. No dependency changes were made. The last retained advisory snapshot is **16 moderate, 0 high, 0 critical** and is stale; do not treat it as a current audit. All local app/backend and Functions tests, lint, and TypeScript checks passed after the notification isolation change. The staging dispatcher now defaults deny unless environment, Supabase project, Firebase project, synthetic recipient UIDs and device-token hashes agree; seven targeted isolation tests pass. Deno is unavailable locally, so full Deno runtime compilation was not verified. No staging function deployment occurred.

## Fresh audit — 7 December 2026

`npm audit` now completes: **16 moderate, 0 high, 0 critical**. `npm audit --omit=dev`: **3 moderate, 0 high, 0 critical**. Most findings are in the `firebase-tools` development CLI dependency tree; the remaining counted production dependencies are the Expo/fingerprint/minimatch tooling chain. Expo 58.1.1 and @expo/fingerprint 0.22.0 are the latest registry versions observed; applicable minimatch/glob patched releases are not available within currently required major ranges. The Firebase CLI latest queried version is 15.38.1, but its dependency ranges include affected majors and a safe fix was not demonstrated. No overrides/force updates were made. Moderate advisories remain open pending reachability review and compatible upstream fixes.

## Day 5 payment security follow-up — 7 December 2026

The updated Razorpay Edge Function was deployed only to staging as v2. It requires a `rzp_test_` key ID before provider actions, verifies app sessions through the staging PostgREST identity RPC, validates payment state server-side, and checks exact raw-body webhook HMAC. Hosted probes rejected unauthenticated requests (401), unauthorized Origin (403), and bad HMAC (401); a signed unsupported no-op event returned 200. No payment-provider API request was made. Previously exposed test credentials are not confirmed rotated, and no live credentials were inspected or used. No new dependency was added. The new recovery helper's 5 tests pass; app/backend 342 passed (3 skipped), Functions 116 passed, ESLint and both TypeScript checks passed. Production remains NO-GO.
# Audit refresh — 9 December 2026

`npm audit --omit=dev --audit-level=high` could not reach `registry.npmjs.org` (`ENOTFOUND`). No dependency change was made. The latest successful audit remains the earlier snapshot of 16 moderate, 0 high and 0 critical; it is not current evidence for today. Keep dependency risk open until a fresh registry-backed audit and reachability review can run.

Retry — 9 December 2026: `npm ping` and `npm audit` again fail resolving `registry.npmjs.org`. No fresh advisory data or package change resulted; historical counts remain stale.

## Retry — 9 December 2026

The audit command was retried and again failed resolving `registry.npmjs.org`; no fresh advisory data was obtained and no dependency was changed. Retain the historical count as stale and keep the security audit open.

## Final blocker follow-up — 9 December 2026

A fresh registry-backed audit remains unavailable: workstation DNS resolution to `registry.npmjs.org` failed (`ENOTFOUND`). No advisory refresh or dependency modification was performed. The earlier moderate/high/critical snapshot remains stale and must not be treated as current.
