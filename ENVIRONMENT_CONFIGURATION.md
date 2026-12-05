# Environment configuration

Staging: wfjsjsmbesykvvbcsqft. Production: cxqulxxpaorglpwowaoq. They are separate databases and credentials. Client variable names: EXPO_PUBLIC_DESII_ENVIRONMENT, EXPO_PUBLIC_AUTH_MODE, EXPO_PUBLIC_DESII_BACKEND, EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, EXPO_PUBLIC_DESII_SHOP_ID. Keep private keys/service-role/SMTP/MSG91/Razorpay secrets out of EXPO_PUBLIC_* and Git.

Use npm run check:staging and npm run start:staging; the explicit Metro environment resolver prevents default dotenv overrides. Do not replace production configuration. Seeded catalog exists for desi-bites-staging and qa3-restaurant; the synthetic restaurant and existing shop retain disabled ordering flags. This is deliberate: enabling orders and verifying protected flows is a separate Day 4 acceptance task. Existing business settings were not overwritten.

Day 5 server prerequisites for desii-razorpay: SUPABASE_URL/SUPABASE_DB_URL, RAZORPAY_KEY_ID (rzp_test_ only), RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, DESII_WEB_ORIGIN. Dispatcher: SUPABASE_DB_URL, DESII_NOTIFICATION_DISPATCH_KEY, FIREBASE_FCM_SERVICE_ACCOUNT_JSON, approved Cron/Vault configuration. Verify secret presence without printing values. These functions are absent from staging and were not deployed today. Production versions remain unchanged.

MSG91 Email OTP/SMTP configuration and login implementation remain Day 6. No new hosted Auth account, verification state, OTP or session was created by the seed. Application fixture IDs are not sign-in credentials.
