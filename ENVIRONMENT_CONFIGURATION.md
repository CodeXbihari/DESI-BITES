# Environment configuration

Staging: wfjsjsmbesykvvbcsqft. Production: cxqulxxpaorglpwowaoq. They are separate databases and credentials. Client variable names: EXPO_PUBLIC_DESII_ENVIRONMENT, EXPO_PUBLIC_AUTH_MODE, EXPO_PUBLIC_DESII_BACKEND, EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, EXPO_PUBLIC_DESII_SHOP_ID. Keep private keys/service-role/SMTP/MSG91/Razorpay secrets out of EXPO_PUBLIC_* and Git.

Use npm run check:staging and npm run start:staging; the explicit Metro environment resolver prevents default dotenv overrides. Do not replace production configuration. Seeded catalog exists for desi-bites-staging and qa3-restaurant; the synthetic restaurant and existing shop retain disabled ordering flags. This is deliberate: enabling orders and verifying protected flows is a separate Day 4 acceptance task. Existing business settings were not overwritten.

Day 5 server prerequisites for desii-razorpay: SUPABASE_URL/SUPABASE_DB_URL, RAZORPAY_KEY_ID (rzp_test_ only), RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, DESII_WEB_ORIGIN. Dispatcher: SUPABASE_DB_URL, DESII_NOTIFICATION_DISPATCH_KEY, FIREBASE_FCM_SERVICE_ACCOUNT_JSON, approved Cron/Vault configuration. Verify secret presence without printing values. These functions are absent from staging and were not deployed today. Production versions remain unchanged.

MSG91 Email OTP/SMTP configuration and login implementation remain Day 6. No new hosted Auth account, verification state, OTP or session was created by the seed. Application fixture IDs are not sign-in credentials.


## Day 3 final verification — December 5, 2026 (authoritative update)

Verified staging target: wfjsjsmbesykvvbcsqft. Production: cxqulxxpaorglpwowaoq. Staging build explicitly loads existing .env.staging with EXPO_NO_DOTENV=1 and DESII_BUILD_TARGET=stage1; Metro override uses separate port 8102. App ID stays com.desi.app.stage1. Production environment files were not changed. Secrets were neither copied from hosted stores nor printed.

Frontend receives only intended public project URL/publishable configuration; service-role/provider/signing credentials belong exclusively in secure server configuration. Public configuration does not prove a valid user session. Earlier auth/env changes in the dirty workspace are not promoted. Do not substitute production keys to resolve staging errors.

Provider gates: Day 5 requires independently configured staging Razorpay test-mode and FCM dispatcher/Cron with receipt evidence; Day 6 requires MSG91 verified email sender/domain/DNS/template/channel configuration and secure identity mapping. Existing secrets' correctness/permissions are not certified in this batch. EAS project linkage, production signer and known hosted source revision remain missing release evidence.

## Day 5 environment verification — 7 December 2026

`.env.staging` has only public Supabase client/environment configuration and deployment selectors. `.env.production` is absent locally. Staging Razorpay server variables are not configured in the staging project. Stage 1 Google Services config is a placeholder project; the production config is `desi-bytes-dbc89` and must not be used for staging sends. Server keys/FCM account material belong in staging Edge Function secrets, not Expo `EXPO_PUBLIC_*` values.
