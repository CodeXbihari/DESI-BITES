# Day 3 dependency security report

Baseline: 41 affected package entries, 26 high and 1 critical. After targeted patches: **18 entries: 17 moderate, 1 high (tar), 0 critical**. These are dependency/advisory entries, not independent demonstrated exploits. Production remains NO-GO while the remaining archive/build risk and other gates are unresolved.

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
