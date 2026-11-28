# Stage 7 native device verification checklist

## Tested build and safe test boundary

The local Android artifact is `android/app/build/outputs/apk/stage1/app-stage1.apk`.
It is the debuggable `com.desi.app.stage1` build, uses the synthetic Stage 1
Firebase project and debug signing, and requires the Metro development server
plus the loopback emulator forwarding documented in
[`android-stage1-emulator.md`](./android-stage1-emulator.md). It is not a
customer release APK. The regular `com.desi.app` configuration uses a separate
non-demo Firebase project; do not use it for destructive emulator workflows.

Run customer, owner and staff flows only with the isolated Stage 5 runner and
synthetic project described in
[`security-hardening.md`](./security-hardening.md). Keep emulator fixtures on
their exact loopback endpoints. Do not use real SMS, FCM pushes, billing Maps
requests or production Firebase data during this checklist.

## Android device checklist

- [ ] Install the Stage 1 APK on an Android test device and confirm it starts
  only after the emulator setup is reachable; confirm failure stays on the
  isolated Stage 1 screen and never falls back to another Firebase target.
- [ ] Sign in using a synthetic Firebase Auth account. Confirm account identity
  survives an app restart and a second account cannot see the first account's
  saved data. Do not request a real SMS in this test pass.
- [ ] Load the synthetic menu, search, add/remove items and quantities, and
  confirm the cart remains consistent after backgrounding and reopening.
- [ ] Complete a pickup order with the test-only unpaid payment flow. Confirm
  the order appears in history, details refresh, and invalid status actions are
  rejected.
- [ ] Complete delivery checkout using a synthetic saved address. Confirm
  address ownership checks, owner acceptance, kitchen status, eligible staff
  assignment, reassignment conflict handling and handoff progression.
- [ ] Sign in as owner and verify accept/reject and kitchen transitions. Sign
  in as eligible delivery staff and verify only assigned delivery orders are
  available; verify a pickup order cannot be assigned to delivery staff.
- [ ] Test foreground location permission, explicit sharing consent, active
  assignment gating, expiry and stop-on-logout/revocation behavior.
- [ ] Enable notification preferences and verify the explanation is shown
  before Android's permission prompt. Confirm the `order_updates` channel,
  notification permission behavior on API 33+, and that the displayed title and
  body contain no private address or phone data.
- [ ] In an approved non-production Firebase project, verify FCM token
  registration is bound to the signed-in UID, repeat registration is safe,
  refresh replaces the prior token, preference changes persist, and logout
  removes the current account's token. Do not send a push until an owner has
  approved a dedicated test project and test recipient.
- [ ] With a safe test sender, check foreground display, background/system tray
  display, process-killed delivery, tap behavior, duplicate suppression and
  invalid-token cleanup. Notification tap routing to a specific order is not
  currently implemented and must be recorded as a product gap.
- [ ] App Check development: use the debug provider only with a registered,
  non-production debug token kept private. Verify the request carries a token
  and the callable rejects missing/invalid tokens in a controlled non-production
  backend. Never paste debug tokens into source, tickets or logs.
- [ ] App Check release: distribute from a Play internal/closed test track so
  Play Integrity can attest the signed package. Confirm the release build uses
  Play Integrity rather than debug attestation and validate App Check metrics
  before any enforcement decision.

## iOS device checklist

- [ ] Generate and review an iOS native project in a separate planned change;
  this checkout currently has no `ios/` directory and Xcode/simctl are not
  installed on this workstation.
- [ ] Confirm the RNFirebase App Check config plugin inserts
  `RNFBAppCheckModule.sharedInstance()` before Firebase configuration in the
  generated AppDelegate. Review the resolved SPM graph for duplicate
  AppCheckCore classes before launching.
- [ ] Register the iOS bundle ID, configure App Attest with DeviceCheck fallback
  and the required Apple entitlement, sign on a real supported iPhone, and
  confirm a release attestation token reaches a non-production callable.
- [ ] Configure Push Notifications capability, Background Modes for remote
  notifications, and an APNs authentication key linked to the Firebase app.
  Confirm APNs registration, FCM token refresh and token ownership before any
  approved test push.
- [ ] Repeat the customer, owner/staff, foreground/background notification,
  notification permission, logout cleanup and invalid-token cases above on a
  physical device. Test notification tap routing separately; it is not wired to
  order navigation yet.

## Current outcomes

- Android Stage 1 APK build: passed with JDK 21 and the local debug signing
  config. The resulting APK is a development build and requires Metro.
- Android installation/device execution: pending; ADB found no attached device.
- iOS build/device execution: blocked on Xcode and the absent generated `ios/`
  project. The configured dynamic frameworks also require reviewing the open
  RNFirebase/AppCheckCore duplicate-class issue before considering iOS ready.
- Real App Check attestation and FCM delivery: pending Firebase/Apple/Google
  setup and a non-production test project. No real push or SMS was sent.
