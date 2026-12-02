# Desii Bites external integration and launch checklist

This checklist separates repository implementation from owner/provider setup.
Do not send passwords, API keys, webhook secrets, OTPs, signing keys or App
Check debug tokens to Codex, ChatGPT, source control, tickets or logs. An
authorized operator should configure them directly in the named provider or
Firebase Secret Manager workflow.

## MSG91 customer OTP

- [ ] Verify the MSG91 business account, sender identity and Indian SMS route.
- [ ] Submit and obtain approval for the OTP template; confirm it contains
  MSG91's `##OTP##` variable and matches applicable DLT/template requirements.
- [ ] Place `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` in Firebase Functions
  Secret Manager using an authorized interactive terminal. Do not put either
  value in `.env`, Expo public variables or app source. See [MSG91 setup](./msg91-auth.md).
- [ ] Deploy the three OTP callables only during an approved non-production
  rollout after App Check is registered.
- [ ] Send and verify an OTP to an authorized test number; check existing-user
  UID preservation, signup-only account creation, expiry, resend, throttling,
  and safe logs. No real-phone verification has been done by this implementation pass.

## Razorpay payments

- [ ] Complete merchant KYC and enable orders, capture, refunds and settlements.
- [ ] Configure test `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and
  `RAZORPAY_WEBHOOK_SECRET` through Firebase Functions Secret Manager. Keep the
  private credentials server-only; the checkout key ID is returned to the client
  by the server as a public checkout value.
- [ ] Register the deployed `paymentProviderWebhook` endpoint and the required
  payment/capture/failure/refund events. Match the webhook secret exactly and
  verify signed delivery/retries.
- [ ] Test sandbox success, cancellation, decline, delayed/duplicate webhook,
  signature mismatch, order mismatch, duplicate payment, partial/full refund,
  refund retry, and ledger reconciliation. Use sandbox only; no sandbox payment
  was performed in this code review.
- [ ] Reconcile provider settlement reports against the owner ledger.
- [ ] Require a separate owner release approval before replacing test secrets
  with live secrets or enabling live payment traffic.

## Firebase, Maps and FCM

- [ ] Register the production Web and Android Firebase apps in the pinned
  production project and configure phone authentication, authorized web
  domains, Android signing fingerprints and recovery contacts.
- [ ] Register web reCAPTCHA and Android App Check providers. Configure public
  client values only in the approved build environment; store server secrets in
  Secret Manager. Review App Check metrics before enforcement/release.
- [ ] Review production Firestore rules and indexes for the actual project and
  query plan; deploy only through the separately approved release.
- [ ] Enable Maps SDK for Android and Maps JavaScript API in a billing-enabled
  Google Cloud project. Restrict Android keys by package/signing fingerprints;
  restrict web keys by production HTTP referrers and API. Enter keys in the
  approved platform build environment.
- [ ] Configure Firebase Cloud Messaging for the registered apps. Set the web
  public VAPID key in the web build environment; configure Android Firebase
  messaging registration. Verify user permission, token refresh/invalidation,
  foreground/background delivery, notification tap and logout cleanup on test
  devices/browsers.

## Shop and delivery policy

- [ ] Verify the legal shop name/identity, production shop ID, owner Firebase
  UID, contact details, timezone and shop coordinates with the authorized owner.
- [ ] Verify the original 122-item catalog import against the owner-approved
  source without changing its items or prices.
- [ ] Have the owner supply actual delivery pincodes/zones, fees, minimum order
  values, free-delivery thresholds and delivery/order acceptance settings.
- [ ] Dry-run bootstrap, inspect the target shop and import output, provision
  only the verified owner, then configure delivery while it remains disabled.
- [ ] Owner reviews each zone and fee, then explicitly enables order acceptance
  and delivery only after successful quotation checks.

## Release and operations

- [ ] Complete physical Android testing for customer, owner and staff flows,
  App Check, Maps/location consent, notification permissions/taps, payment
  sandbox, order history and recovery from network interruption.
- [ ] Verify the production web export/hosting behavior on the actual HTTPS
  domain, including OTP, maps, service worker, push, checkout and deep links.
- [ ] Select approved backup RPO/RTO, bucket, retention and privacy policy;
  configure scheduled exports/alerts and record a non-production restore drill.
- [ ] Review logs, error alerts, refund/reconciliation runbooks, support contact
  and incident process. Confirm no secrets or personal data are logged.
- [ ] Obtain independent release approval. Production deployment and live
  payment activation are deliberately outside this implementation review.
