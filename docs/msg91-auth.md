# Customer OTP with MSG91 and Firebase Auth

Customer login/signup requests go to callable Firebase Functions. Functions
send and verify OTP through MSG91 and return a Firebase custom token only after
MSG91 returns `type: "success"`. The app signs in with Firebase Auth using that
token. Existing Firebase accounts are found by normalized phone number first,
so their UID and Firestore profile/order ownership remain unchanged. New Firebase
accounts are created only after successful verification and only when the
customer selected account creation.

Owner and delivery staff sign-in remains Firebase Phone Auth. Their access still
depends on the existing server-verified shop membership checks.

## Configure Functions secrets later

Do not put these values in `.env`, `.env.example`, Expo public variables, or app
configuration. From an authorized project checkout, set them interactively so
the values are not included in shell history:

```sh
firebase functions:secrets:set MSG91_AUTH_KEY --project YOUR_FIREBASE_PROJECT_ID
firebase functions:secrets:set MSG91_OTP_TEMPLATE_ID --project YOUR_FIREBASE_PROJECT_ID
```

The OTP template in MSG91 must be approved/configured for Indian SMS and contain
MSG91's `##OTP##` variable. Customer OTP uses a six-digit code and five-minute
expiry. Send is limited to five per phone per hour and twenty per source IP per
hour, with a 30-second cooldown. A challenge permits five verification attempts
and up to two resends. Server challenge state contains no OTP; direct client
Firestore access is denied by the existing catch-all rules. No OTP, MSG91 key,
template ID, or raw provider response is logged or returned to the app.

When the change is reviewed and ready for an explicitly approved release, deploy
only the three customer OTP callables after setting the secrets:

```sh
firebase deploy --only functions:customerOtpSend,functions:customerOtpResend,functions:customerOtpVerify --project YOUR_FIREBASE_PROJECT_ID
```

Those commands are documentation only; this work did not set secrets or deploy.
The challenge and rate-limit TTL field policies are declared in
`firestore.indexes.json`; apply them during the approved rollout with
`firebase deploy --only firestore:indexes --project YOUR_FIREBASE_PROJECT_ID`.
TTL deletion is asynchronous; server-side expiry checks remain authoritative.

## App Check and rollout

Web and native clients initialize App Check in production builds, and the
customer OTP callables use the shared production App Check enforcement policy.
The Android release provider uses platform attestation; web uses the configured
reCAPTCHA site key. Register the production web and Android apps/providers,
configure the site key and Android attestation in Firebase Console, and review
App Check metrics before enforcing or releasing. Client initialization and
callable enforcement code are implemented; Console registration and real token
verification have not been performed here. No production Firebase settings
were changed.

## Controlled real-phone verification

After an approved deployment, configure a test MSG91 auth key and approved OTP
template as Functions secrets. Use an authorized test phone number, select the
customer flow, request one code, and enter the received code before its five
minute expiry. Confirm Firebase Auth resolves to the expected existing UID (or
creates a new UID only for the signup flow), then confirm that existing profile
and order records still use that UID. Check Functions/MSG91 delivery status
without copying OTPs or credentials into logs or tickets. This repository has
not yet completed a real SMS send/verify test.

## Provider contract

MSG91 template OTP endpoints and verification semantics follow the [official
Send OTP](https://docs.msg91.com/otp/sendotp), [Verify OTP](https://docs.msg91.com/en/otp/verify-otp), and [Resend OTP](https://docs.msg91.com/en/otp/resend-otp)
docs. In particular, HTTP 200 is insufficient for verification: only a response
whose `type` is exactly `success` may lead to Firebase token issuance.
