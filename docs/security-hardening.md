# Security hardening: App Check and notification controls

## App Check architecture

The app uses React Native Firebase App Check on Android and iOS and the Firebase
JavaScript SDK's reCAPTCHA v3 provider on web. Native initialization is awaited
before the Auth observer starts. Native raw callable transports attach the
App Check token in `X-Firebase-AppCheck`; SDK-managed web calls use the App Check
instance initialized before Auth. Callable Functions use `enforceAppCheck` and
also reject a missing verified `request.app` context in their handler outside
the exact synthetic local emulator configurations. Only that local boundary
turns off the callable framework's pre-handler check. The context is supplied
by the callable runtime after token verification; a client cannot manufacture
it.

The Functions in this project are v2 `onCall` callables and Firestore background
triggers. App Check enforcement is applied to the callables only. Firestore
triggers are trusted server events and do not receive callable request tokens.
The trigger dispatcher separately validates customer order ownership, active
delivery membership, current assignment and notification preferences before
sending. No plain HTTP Functions endpoint is being used for these operations.

### Provider and app setup

- Android release builds use Play Integrity. Register the Android Firebase app
  with its exact package name and signing certificate fingerprints, enable
  Play Integrity in Firebase App Check, and make sure the Play Console app and
  signing setup meet Play Integrity requirements.
- iOS release builds use App Attest with DeviceCheck fallback. Register the iOS
  bundle ID, enable App Attest for the app in Apple Developer settings, and
  validate the signed device build and fallback behavior on supported devices.
- Web builds use Firebase reCAPTCHA v3 and the public
  `EXPO_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` environment value. Restrict the
  associated site key to the intended hostnames.
- Expo native builds include the React Native Firebase App Check config plugin.
  Rebuild the native app after changing native plugins. Do not hand-edit
  generated native build output as a substitute for rebuilding.

Development native builds use the RNFirebase debug provider. There is no App
Check emulator. The SDK may print a generated debug token in local device logs;
register it privately in the Firebase console for a non-production development
app, keep it out of source control and support logs, and never paste it into
chat. Release builds select attestation providers and do not use the debug
provider. The Stage 1/Stage 5 synthetic emulator bypass is strictly bound in
code to the expected `demo-` project and exact loopback endpoints; it does not
disable App Check for a normal Firebase project.

### Production enforcement status

Callable source code now requires App Check. No production Firebase setting was
changed, and this repository has not been deployed. Before enabling enforcement
for any production Firebase product, register and verify each app, test the
production signing identities, confirm token metrics and legitimate client
traffic, then enable enforcement as a separately reviewed Firebase-console
operation. Missing, malformed, expired or otherwise invalid tokens are rejected
by the callable platform; clients show a generic retry/update message and do
not log the token.

This is not yet declared production-ready. Real Android Play Integrity and iOS
App Attest/DeviceCheck verification has not been performed. There is also an
upstream RNFirebase issue reporting duplicate AppCheckCore classes for Expo 58,
RN 0.88 and dynamic iOS frameworks when another SPM dependency includes
AppCheckCore ([issue #9419](https://github.com/invertase/react-native-firebase/issues/9419),
[fix PR #9496](https://github.com/invertase/react-native-firebase/pull/9496)).
This app's iOS native dependency graph has not been built on-device; verify that
the upstream fix is included in the selected RNFirebase version if the graph
contains a second AppCheckCore dependency.

## Notification mutation limits

`notificationManage` derives identity solely from verified Firebase Auth
(`request.auth.uid`). Device registration allows 20 operations per user in a
fixed one-hour window with a three-second cooldown. This accommodates normal
multi-device sign-in and token refresh while bounding repeated registration
loops. Preference changes allow 30 actual changes per fixed one-hour window with a
one-second cooldown; unchanged retries are idempotent and do not consume quota.
The values are exported constants and can be adjusted after observing legitimate
usage.

Each operation stores one small rate state document under that user's
`notificationRateLimits` subcollection. Firestore transactions serialize the
rate check and mutation, so concurrent requests cannot overshoot the quota.
The next request after the fixed window expires resets the state; no scheduled
cleanup is needed. Malformed state fails closed. A registration token is
hashed for its document ID, never logged, and cannot be claimed by a different
UID until the owning UID unregisters it. Re-registering the same token for the
same UID is idempotent, so a normal login retry does not consume quota.
Unregister only deletes a token owned by the authenticated caller. Existing dispatcher checks still require current
order ownership or active delivery membership before sending.

## Dependency audit snapshot

The Stage 6 lockfile audit reports 26 affected package entries: 10 high and 16
moderate (zero critical). It exposes six unique advisory records: one high and
one low [`@grpc/grpc-js` issue](https://github.com/advisories/GHSA-m9gg-hp2v-232j)
and [one low gRPC issue](https://github.com/advisories/GHSA-f596-whhp-79r4),
plus moderate [glob](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
[minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[@opentelemetry/core](https://github.com/advisories/GHSA-8988-4f7v-96qf), and
[uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq) advisories. The high gRPC certificate
authorization finding is reached through `firebase@13.1.0` →
`@firebase/firestore@4.19.0` → `@grpc/grpc-js@1.9.16`; this is a Node gRPC
transport dependency and is not part of the browser Firestore network transport,
but remains relevant to Node consumers and test tooling. The linked low gRPC
finding concerns server error messages. `expo@58.0.24` reaches vulnerable
`minimatch` through `@expo/fingerprint`; `firebase-tools@15.36.0` reaches
`glob`, `minimatch`, `uuid`, and OpenTelemetry through its emulator/cloud CLI
tree. `@firebase/rules-unit-testing@6.0.0` inherits the audit label through its
Firebase peer, and RNFirebase app/auth/firestore/messaging/app-check packages
inherit the finding through the same Firebase peer relationship. The affected
paths are primarily tooling/test/runtime dependency paths; npm's package-level
high count is not 10 distinct high advisories.

The audit's suggested fixes include major downgrades to Expo 52, Firebase 9.14
and Firebase CLI 13.11.2, which are incompatible with this app's Expo 58,
Firebase 13 and Firebase CLI 15 baseline. No automatic audit fix was run and no
unrelated versions were changed. A later planned Expo/RN/Firebase compatibility
upgrade should recheck the transitive gRPC requirement; update CLI tooling and
its nested packages only to a release verified against the current emulator
suite. Keep the current lockfile pinned until those changes pass compatibility
checks.

## Remaining verification

The isolated Stage 5 emulator suite uses the synthetic
`demo-desi-bites-stage5-test` project and loopback-only ports. Emulator tests
exercise callable authorization and data workflows; emulator dispatch does not
call FCM. App Check cannot be validated by Firebase emulators, so real-device
provider attestation and FCM delivery remain separate Android/iOS checks.
