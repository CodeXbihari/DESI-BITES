# Push notifications

## Current implementation

Native Android/iOS users can opt in from Profile → Order Notifications. The
screen explains the data use before requesting operating-system permission.
Customer order updates and delivery assignment alerts have separate preferences;
both default to off. Push registration is disabled in mock and local customer
emulator sessions. Web push is not implemented.

The app requests the FCM registration token only after opt-in, sends it with the
Firebase ID token to `notificationManage`, and never submits a notification
event or recipient UID. The callable takes the UID from verified Firebase Auth,
hashes the token for its server-only document key, and associates the token with
one account at a time. Token refresh replaces the association. Logout removes
the server association before Firebase sign-out and deletes the local FCM token.
If the server cannot confirm removal, logout stays signed in and reports the
error so the device is not silently left registered.

Only the trusted `orders/{orderId}` Firestore update trigger creates notification
outbox events. Stable event IDs and per-device delivery receipts suppress
retries and duplicate sends. Before sending, Functions rechecks the customer's
order ownership or the delivery order, active staff membership, and current
assignment as applicable. Preferences are server-read. Invalid/expired FCM
tokens are removed only if the token still belongs to the intended UID;
transient send failures remain retryable by Cloud Functions. Emulator dispatch
is explicitly suppressed. No push has been sent during implementation or tests.

Notification titles and bodies are generic. FCM data contains only event ID,
event type, and order ID; it excludes names, addresses, phone numbers, order
items, and prices. Firestore Rules deny direct client reads/writes for tokens,
preferences, the outbox, and delivery receipts.

Event mappings include accepted/rejected, kitchen preparation and packed
progress, ready for pickup, delivery assignment/progress, and completed or
cancelled orders. Active delivery staff can receive new assignment and
assignment changed/cancelled alerts. A pickup order cannot emit a staff delivery
assignment event and is rejected again by dispatch authorization if malformed
data reaches the outbox.

Exactly-once delivery cannot be guaranteed across an FCM success followed by a
process crash before the receipt write. Event IDs and receipt leases make normal
trigger retries idempotent; a lease that expires after an ambiguous network
outcome can still result in a duplicate. Notification content therefore stays
safe and non-sensitive if shown more than once.

## Android setup

- Register the Android application in the Firebase project and include its
  `google-services.json` at the path configured for Expo. Rebuild the native app
  after adding Firebase Messaging or changing native configuration.
- Android 13 and later require notification permission. The app declares
  `POST_NOTIFICATIONS` and requests it only when the user turns on a preference.
- The app creates the `order_updates` notification channel after opt-in. Users
  can change that channel's sound and importance in Android system settings.
- Test foreground display, background delivery, app termination, permission
  denial, token refresh, and logout on a real device.

## iOS setup

- Register the iOS bundle ID and include the matching `GoogleService-Info.plist`.
- In Apple Developer settings, enable Push Notifications for the app identifier.
  Upload an APNs authentication key in Firebase Console → Project Settings →
  Cloud Messaging. Confirm the intended development and distribution signing
  profiles carry the capability. The app registers for remote messages after
  opt-in and asks for permission at that time.
- Test APNs delivery on a signed physical iPhone. iOS Simulator delivery does
  not certify APNs setup, production provisioning, or background behavior.

## External configuration still required

The notification callable and Firestore triggers are source code only; they were
not deployed. Production notifications require a separately approved Functions
deployment, a production-ready order backend/rules review, App Check and abuse
controls, Firebase Messaging enabled for the project, and the Android/iOS
configuration above. The native preference UI will show a setup error until
`notificationManage` is available. No production Firebase resources were
changed here.

## Verification

- Unit coverage: `functions/tests/notificationService.test.mjs` and
  `tests/notificationCallable.test.mjs`.
- Rules and end-to-end coverage: `tests/emulator/firestoreRules.test.mjs` and
  `functions/tests/emulator/notification.test.mjs`.
- The isolated integration runner is `npm run test:emulator:stage5`. It uses
  project `demo-desi-bites-stage5-test`, loopback ports 5101/8180/8185/9199,
  excludes the Stage 1 data seeder, and refuses other project/host settings.
  `seed()` checks the same exact boundary before calling `clearFirestore()`.
  Java 21 or newer is required before the runner starts any emulator.
