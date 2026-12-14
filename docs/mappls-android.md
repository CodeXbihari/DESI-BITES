# Mappls Android development setup

Register each Android variant separately in the Mappls console using its exact
application ID and signing certificate SHA-256. The Stage 1 standalone
application ID is `com.desi.app.stage1`; confirm that the existing Mappls
configuration files match that ID and the certificate used to sign the APK.
The release application may use a different ID and signing key, so its Mappls
configuration must be registered separately. Put each matching `.a.conf` and
`.a.olf` pair in `android/app/` only for the matching build and keep both files
out of Git. The SDK's Gradle script packages them into the Android build.

Set cafe pickup coordinates in the staging environment configuration:

```dotenv
EXPO_PUBLIC_CAFE_LATITUDE=12.916902
EXPO_PUBLIC_CAFE_LONGITUDE=77.513853
```

Run `npm ci` to install the SDK and apply its Android Gradle Plugin
compatibility patch. Rebuild and install with `npm run android`.
Restart Expo after editing the cafe coordinates.

Set `EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED=1` only in the staging environment after
the package/signature registration is confirmed. Leave it unset or set to `0`
if the SDK rejects the registration. The external Mappls link works
independently of the embedded map.

In the delivery dashboard, open an assigned order and select **View route**.
The Android map centers on the cafe for pickup, or on the stored customer
coordinates for drop-off when available. **Open in Mappls** launches external
biking navigation, with a Mappls HTTPS fallback. Customer tracking opens the
same Mappls directions on Android when the order has coordinates. The map
screen itself does not render a route line or ETA; the separate live tracking
screen uses authorized backend location data when a delivery agent shares it.

The Android credentials cannot enable a native iOS map or an embedded Web map.
Those platforms need their own Mappls registrations. Before production, verify
the production application ID and store signing certificate in Mappls Console,
then install and test a release-signed candidate on physical Android hardware.
