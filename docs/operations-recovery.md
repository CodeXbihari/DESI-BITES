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
