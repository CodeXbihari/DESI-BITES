# Production operations and recovery

This is a preparation runbook, not evidence that a backup, alert, or production
recovery system is active. No production Firebase or Google Cloud resources were
changed.

## Before opening production

1. The owner chooses and records a recovery point objective, recovery time
   objective, export cadence, and retention period. Do not infer these from the
   application.
2. In the production Google Cloud organization, provision a Firestore export
   bucket with owner-approved location, encryption, IAM, retention/lifecycle,
   and billing. Grant the export identity only the permissions needed to write
   exports; keep the bucket access separate from customer app credentials.
3. Configure scheduled Firestore exports using the approved cadence and bucket.
   Restrict schedule administration to the production operators. Alert on
   failed or missing exports and on billing budget thresholds.
4. Configure Cloud Functions/Error Reporting alerts for elevated failures,
   payment webhook errors, and exhausted notification retries. Logs use
   structured event/code fields and should not be expanded to include phone
   numbers, addresses, payment secrets, tokens, or full provider responses.
5. Review the retention and privacy policy for orders, addresses, locations,
   notification tokens, OTP challenges, payment/refund records, logs, and
   exported copies. Firestore TTL expiry is asynchronous and is not a backup or
   an immediate deletion guarantee.

## Restore drill

1. Use a separately controlled non-production Firebase project and a new
   isolated destination database/bucket path. Confirm project IDs and IAM before
   reading an export.
2. Restore a recent export into non-production only. Verify shops, menu item
   count (122), categories, representative orders/history, shop memberships,
   delivery-zone settings, and the expected index/rule configuration. Never
   restore OTP challenges, rate limits, push tokens, active location shares, or
   payment intents as usable live credentials/state; clear or sanitize these
   sensitive/transient records in the non-production drill.
3. Record restore start/end time, errors, data omissions, and achieved RTO/RPO.
   Repeat after changes to export configuration or retention.
4. A production restore requires an incident owner, an approved maintenance
   window, a fresh export, a written data-loss decision, and an independent
   authorization. Never point this drill at production and never overwrite
   production data from a restore exercise.

## Recovery limitations

Firestore exports protect document data, not application binaries, Firebase
Authentication users, provider configuration, Secret Manager values, IAM,
Hosting artifacts, or Maps/App Check registrations. Document the separately
controlled recovery path for each. Payment capture/refund truth must be
reconciled with Razorpay after provider credentials are configured; do not infer
settlement from a restored local payment document. MSG91 and Razorpay secrets
must be reissued or restored through approved Secret Manager access and must
never be copied into exports or this repository.

## External operations setup still required

- Owner-approved RPO/RTO, export schedule, retention, privacy policy and
  incident contacts.
- A secured export bucket, least-privilege export identity, billing/budget
  alerts, scheduled export, and monitoring alert policies.
- A non-production restore drill with recorded results before launch.

## Supabase migration release and rollback

Keep Firebase Auth, FCM, and the current Firestore traffic in place while
testing the Supabase preview. The app requires `EXPO_PUBLIC_DESII_BACKEND=supabase`
in a development bundle, alongside the existing Firebase public configuration,
`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and
`EXPO_PUBLIC_DESII_SHOP_ID`. Production app configuration still rejects this
backend switch.

Before accepting orders on Supabase:

1. Keep Firebase on Spark. Use the `desii-firebase-auth` Edge Function with
   its separate Firebase Auth service account and existing MSG91 credentials.
   Verify new and existing accounts receive `role: authenticated` while their
   independent application claims and shop memberships are preserved. See
   [MSG91 sign-in](msg91-auth.md) for preview settings and staff sign-in.
2. In Razorpay Test Mode, generate a test key pair. In Supabase Edge Function
   Secrets save `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and a distinct
   `RAZORPAY_WEBHOOK_SECRET`. Set `DESII_WEB_ORIGIN` to the exact origin used
   for web checkout. Deploy `desii-razorpay` using the repository configuration,
   then configure the Test Mode webhook at
   `https://cxqulxxpaorglpwowaoq.supabase.co/functions/v1/desii-razorpay/webhook`.
   Subscribe to `payment.captured`, `payment.failed`, `order.paid`,
   `refund.processed` and `refund.failed`. Check capture, failure, cancellation,
   duplicate delivery, partial and full refunds, and reconciliation in Test Mode.
3. Use a dedicated Firebase service account with permission to send messages
   for `desi-bytes-dbc89`. Save its credential JSON and a dedicated random
   dispatch key as `FIREBASE_FCM_SERVICE_ACCOUNT_JSON` and
   `DESII_NOTIFICATION_DISPATCH_KEY` in Supabase Edge Function Secrets.
   Deploy `desii-notification-dispatch`, then manually verify a dispatch and
   opt-in delivery in foreground and background for each role. Add the same
   dispatch key to Supabase Vault as `desii_notification_dispatch_key` and
   run `supabase/operations/install-notification-cron.sql` as a database
   administrator. Cron checks for eligible outbox work before invoking the
   function. Confirm job responses and alert on failed deliveries.
   Its daily cleanup also removes expired drop-off pins from unpaid quotes.
4. Configure the shop pin, real service pincodes, fees, and an approved
   delivery agent in Supabase. For Android preview, supply the matching
   Mappls `.a.conf` and `.a.olf` files in `android/app/` after prebuild and
   set `EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED=1` for prebuild and Gradle.
   Set `EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED=1` for internal Android
   builds that test user-started foreground tracking during external navigation.
   Keep SDK license files and signing material outside Git. Register the
   release package and signing fingerprint in Firebase and Mappls separately.
5. Before cutover, capture consistent backups of Firestore and PostgreSQL in
   restricted encrypted storage. Verify `supabase/verify-import.sql` and restore
   each backup to a separate environment. Reconcile record counts, menu fields,
   staff membership, and every order, payment, or refund created since the last
   import. Apply the final delta during a controlled pause in order writes.

If rollback is needed before cutover, stop the internal preview. After a
cutover, pause checkout and fulfillment mutations, preserve both databases,
stop Supabase dispatch jobs, and reconcile orders and payment state against
Razorpay before resuming traffic on the prior app/backend. Keep webhook processing
for existing in-flight payments until they are reconciled. Restore data only
into an isolated recovery target until the operator verifies the result.
