# Staging email OTP verification — 17 December 2026

## Scope

Read-only verification against the isolated staging Supabase project. The
production project was not modified and no production OTP was requested. The
staging user performed the APK interactions and reported the outcomes; no OTP
or credential values are recorded here.

## Configuration and connectivity

- `npm run check:staging` passed with `configurationValid: true` for
  `https://wfjsjsmbesykvvbcsqft.supabase.co`.
- Parsed staging client configuration selects `EXPO_PUBLIC_AUTH_MODE=supabase`
  and `EXPO_PUBLIC_DESII_BACKEND=supabase`, with a shop configured and a
  publishable-key-shaped client key. Key value omitted.
- Read-only `GET /auth/v1/health` returned HTTP 200.
- The launcher intentionally reports `authenticationVerified: false` and
  `productionReleaseApproved: false`; it is a configuration check, not a live
  authentication test.

## User-observed APK results

| Flow | Result | Evidence source |
| --- | --- | --- |
| New customer signup OTP delivery | Pass | User reported the code arrived in the staging inbox on their phone. |
| OTP verification and customer route | Pass | User entered the code privately and reported successful verification and customer menu opening. |
| Identity provisioning | Pass by app flow | The authenticated customer route is emitted only after `desii_provision_identity()` returns a valid account UID. No database row was independently queried in this pass. |
| Protected menu read | Pass by user observation | Menu first showed saved cache while refreshing, then user reported loading ended and the menu was current. |
| Session restoration | Pass | User force-closed and reopened the APK and reported remaining signed in without another OTP. |
| Logout and local session clearing | Pass | User logged out, reopened the APK, and reported remaining signed out. |
| Existing-account login and resend | Pass | User reported resend succeeded and login completed with the latest code. |
| Invalid OTP rejection | Pass | User reported one incorrect code was rejected and the session remained signed out. |
| Expired OTP rejection | Pending | Requires the staging project's configured OTP expiry duration and a code allowed to expire. |

These are user-observed end-to-end results, not provider logs or device telemetry.

## MSG91 SMTP evidence

- Supabase's public Auth settings endpoint returned HTTP 200 but did not expose
  SMTP host or sender configuration. This endpoint cannot establish which mail
  provider handled the message.
- The user observed email delivery, but the corresponding MSG91 SMTP log entry
  and message sender/transport have not yet been confirmed.
- A public DNS lookup for the previously supplied sender domain
  `desiibitescafe.in` found two nameservers and a DMARC TXT record, but no apex
  TXT/SPF record or MX record. Confirm that this is still the configured From
  domain and compare DNS with MSG91's exact records before production. No DNS
  changes were made.

MSG91's [SMTP setup guide](https://msg91.com/en/help/transactional-email/how-to-use-smtp-in-msg91)
requires a verified sending domain with its SPF and DKIM records published, and
describes SMTP delivery logs. Supabase's
[custom SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp) confirms
that passwordless email OTPs use the project's configured custom SMTP server.

## Automated checks

- Auth, OTP mapping, persistence, release launcher, and frontend-secret tests:
  22 passed, 0 failed.
- Firebase Functions tests, including MSG91 Email Widget handler coverage:
  116 passed, 0 failed.
- App typecheck, lint, and Functions typecheck passed.

Automated provider tests use mocked dependencies; they do not prove production
SMTP configuration or real inbox delivery.

## Remaining production-only checks

1. Independently verify the production Supabase Auth SMTP host, sender, OTP
   template, and verified MSG91 domain without exposing the password.
2. Send a real production OTP only after explicit approval for a controlled
   test inbox; verify delivery from the MSG91 log and complete customer login.
3. Repeat protected identity/RLS checks for existing customer, owner, and
   delivery identities; staging results do not establish production behavior.
4. Preserve the release gate until the production-specific evidence and
   exact-artifact approval are recorded.
