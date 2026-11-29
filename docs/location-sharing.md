# Google Maps and location sharing

## Current app flows

- **Customer pickup:** Checkout supports an optional estimate (30 minutes, 1
  hour, 2 hours, or no estimate). The active pickup order has a separate
  consent action explaining that the shop owner can see the location. The app
  requests permission only after the customer presses that action. Customers
  can stop sharing; owner completion/cancellation also closes it.
- **Delivery partner:** Share controls appear only on assigned orders at
  `picked_up` or `out_for_delivery`. The partner taps Share, grants foreground
  permission, and sees that the customer and shop owner can view the location.
  Leaving the screen/backgrounding stops the session. Delivery, cancellation,
  reassignment, revocation, or expiry also closes or blocks it.
- **Customer delivery tracking:** Only the order owner can fetch the assigned
  partner's point. The map can show the configured shop coordinates and partner
  point with timestamp/stale status. No route or ETA is returned.
- **Owner tracking:** The owner-only Live locations screen separates Active
  Deliveries and Expected Pickups. Pickup rows show order/status/estimate and a
  location only when consent is active. Owners can mark pickup collected or
  cancelled and cancel active delivery; these server operations stop sharing.

Google Maps renders through Expo Maps on Android and Maps JavaScript API on web.
Android configuration reads `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY`; the web
bundle reads `EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY`. `.env.example` contains empty
placeholders and no key is configured. Restrict the Android key to Maps SDK for
Android and package `com.desi.app` plus debug/release SHA-1 fingerprints. Restrict
the web key by HTTP referrer to the actual site hostnames and Maps JavaScript
API. Google Maps setup requires a Cloud project with billing enabled; no project,
billing, API enablement, or credentials were changed. See the [Expo SDK 58 map
configuration](https://docs.expo.dev/versions/v58.0.0/sdk/maps/), [Google Android
key setup](https://developers.google.com/maps/documentation/android-sdk/get-api-key),
and [Maps JavaScript billing](https://developers.google.com/maps/documentation/javascript/usage-and-billing?hl=en).

The owner can enter the shop's actual coordinates in Settings after verifying
them. The current shop record has no verified coordinates, so the app shows no
shop pin. Delivery destinations currently appear to authorized owners as saved
address text, not map pins: saved addresses contain no coordinates, and this
implementation does not send customer addresses to Google's geocoder. Add
customer-approved destination coordinates or separately approve a geocoding
data flow before adding destination pins.

## Backend contract and privacy

Before sharing starts, the app tells the customer or delivery partner that
Google Maps may process shared coordinates when an authorized tracking map is
displayed. This applies when separately configured Maps keys are present; map
keys are public client configuration and must be restricted by platform and
origin/package. No route or ETA request is made, and delivery addresses are not
sent to Google for geocoding.

`locationManage` uses the exact isolated emulator runtime during emulator tests
and the project-pinned production runtime after an approved Functions release.
It accepts `start`, `update`, `stop`,
customer `delivery` lookup, owner `list`, and the authorized sharer's `mine`
operations. Server checks the Firebase UID, active order, current assignment or
customer ownership, active owner membership for shop lists, and explicit
consent. Coordinates live in `shops/{shopId}/locationShares`, which direct
client Firestore rules deny. The callable returns no other customer's pickup
location, and a delivery customer can read only their own currently assigned
partner's point.

Sessions expire after 90 seconds; readings become stale after 45 seconds.
Updates and reads stop at expiry, terminal pickup/delivery state, assignment
change, or staff revocation. User stop, delivery completion, cancellation,
reassignment, and staff revocation clear coordinates directly. Firestore TTL is
declared for expired `locationShares` documents as a second cleanup path; TTL is
asynchronous and must be enabled during the separately approved index rollout.
Until then, the authorized owner list operation also clears expired coordinates.

The app uses foreground location only. `expo-location` configuration adds
foreground coarse/fine permission and explicitly leaves background and
foreground-service location permissions disabled. If background tracking is
needed, review permissions, Android foreground service requirements, store
policy, user disclosure, and privacy retention before adding it.

The production code is connected but has not been deployed or verified against a
real account. No production Firebase resource changes, billing changes, or
physical-device runtime test were performed. An Expo export is not runtime proof.
