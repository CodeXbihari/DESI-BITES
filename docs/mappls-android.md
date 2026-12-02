# Mappls Android development setup

Register the debug build as `com.desi.app` in the Mappls console using the
SHA-256 of `android/app/debug.keystore`. Extract the matching `.a.conf`
and `.a.olf` into `android/app/` before building. Keep both files out of Git.
The SDK's Gradle script packages them into the Android build.

Set the cafe pickup coordinates in the root `.env.local`:

```dotenv
EXPO_PUBLIC_CAFE_LATITUDE=12.916902
EXPO_PUBLIC_CAFE_LONGITUDE=77.513853
```

Run `npm ci` to install the SDK and apply its Android Gradle Plugin
compatibility patch. Rebuild and install with `npm run android`.
Restart Expo after editing the cafe coordinates.

Set `EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED=1` in `.env.local` to test a verified
Android registration. Leave it unset or set to `0` if the SDK rejects the
registration. The external Mappls link works independently of the embedded map.

In the development delivery dashboard, open an assigned order and select
**View route**. The Android map centers on the cafe for pickup, or on the
stored customer coordinates for drop-off when available. **Open in Mappls**
opens external biking navigation. Customer tracking shows a destination pin
when the order has coordinates. The map does not contain live rider data.

The Android credentials cannot enable a native iOS map or an embedded Web map.
Those platforms need their own Mappls registrations.
