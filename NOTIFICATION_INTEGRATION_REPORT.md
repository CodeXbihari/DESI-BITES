# Notification integration report — staging only

Updated 7 December 2026 (IST).

## Hosted staging evidence

A read-only query targeted staging project `wfjsjsmbesykvvbcsqft` and returned:

- `cron_installed=false`, `http_installed=false`, `dispatch_key_present=false`.
- Registered devices 0; queued events 0; sent deliveries 0; active worker false.
- Database timezone UTC.

The staging function inventory has no `desii-notification-dispatch`. Therefore no push could be tested. No production notification credentials, devices, records or endpoints were used.

## Local dispatcher safety

`supabase/functions/_shared/notificationIsolation.ts` pins exact staging/production Supabase refs and verifies that `DESII_FCM_PROJECT_ID` equals the project ID inside the service-account JSON. Staging rejects production Firebase project `desi-bytes-dbc89` and requires both a bounded synthetic UID allowlist and SHA-256 approved-device-token allowlist. Dispatcher confirms that a queue token remains registered to a UID and checks both allowlists before sending; missing/mismatched configuration returns unavailable (default deny). Function delivery leasing and durable per-event result handling remain in place.

Seven regression tests pass in the app/backend suite. Deno runtime compilation and hosted deployment were not performed. The dispatcher was not deployed and no FCM request was sent.

## Current Firebase app configurations

- Stage 1 `android/app/src/stage1/google-services.json` identifies `demo-desiibites-stage1` (placeholder, no real FCM capability demonstrated).
- Production `android/app/google-services.json` identifies `desi-bytes-dbc89`; it is not approved for staging use.

## Required staging setup

1. Create a separate Firebase staging project; register Android package `com.desi.app.stage1` and add an authorized Android test device.
2. Download that project's Google Services file and update only the staging config/build path, then rebuild Stage 1. Do not copy production credentials.
3. Create a narrowly privileged service account with the required FCM send permission and add its JSON privately as `FIREBASE_FCM_SERVICE_ACCOUNT_JSON` in Supabase staging.
4. Configure `DESII_ENVIRONMENT=staging`, `DESII_FCM_PROJECT_ID`, `DESII_NOTIFICATION_DISPATCH_KEY` (minimum 32 characters), `DESII_STAGING_ALLOWED_RECIPIENT_UIDS`, and `DESII_STAGING_ALLOWED_DEVICE_TOKEN_SHA256` in staging secrets. Never put these in Expo public env.
5. Deploy the audited function to staging only after the allowlisted synthetic device token exists. Run `mode=verify-fcm` validation first; this uses FCM validation-only mode, not delivery. Then explicitly authorize a synthetic-only test send.
6. Install the reviewed `pg_cron`/`pg_net` schedule only after function and secrets are verified. Current staging has neither extension available; no schedule was installed.

Supabase documents Edge Function secrets as server-side environment variables; secret/service keys bypass RLS and must never be bundled into the frontend. [Supabase Edge Function secrets](https://supabase.com/docs/guides/functions/secrets)

## Recheck — 7 December 2026

Staging-only read-only query reconfirmed `pg_cron=false`, `pg_net=false`, dispatch key absent, 0 device registrations, 0 queued events, 0 sent deliveries, and no active worker. `desii-notification-dispatch` remains absent. FCM service-account JSON and all synthetic recipient/device-token allowlist secret names remain absent. The targeted isolation suite passed **7/7** after the Razorpay v2 deployment. No notification function was deployed, no FCM token was registered, and no push or validation-only message was sent. The dispatcher remains blocked pending a separate Firebase staging project, registered Stage 1 app, dedicated least-privilege service account, synthetic device/UID allowlists, and reviewed Cron/pg_net setup.
