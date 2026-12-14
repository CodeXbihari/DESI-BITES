# Android Stage 1 build

Stage 1 is a separate Android application ID (`com.desi.app.stage1`) that mounts the same Desi Bites Expo application as regular builds. It uses the explicitly selected Supabase environment for authentication and database access. Firebase Auth and Firestore emulators are no longer part of this build. Firebase app/messaging remain for FCM only.

## Staging configuration

1. Copy `config/environments/staging.env.example` to the local build environment file and add the staging Supabase publishable key. Do not use the production key.
2. Confirm `EXPO_PUBLIC_DESII_ENVIRONMENT=staging`, `EXPO_PUBLIC_AUTH_MODE=supabase`, and `EXPO_PUBLIC_DESII_BACKEND=supabase`.
3. Set the staging shop ID only after it has been provisioned and its RLS membership setup has been verified.
4. Build with the `stage1` Android build type. The app ID suffix remains `.stage1`; the normal production app ID is unchanged.
5. Verify an email OTP session and then test customer, owner, and delivery permissions against staging.

The `EXPO_PUBLIC_SUPABASE_AUTH_SCHEMA_READY` release gate is not needed for a staging build. Production builds require it to be set to `1` only after the production identity migration is applied and all required authentication/RLS acceptance tests pass.
