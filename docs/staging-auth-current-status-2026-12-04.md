# Staging authentication: current status and acceptance plan

Target: `wfjsjsmbesykvvbcsqft` only. Branch:
`repair/supabase-verification-dec15`. This document supersedes historical
status statements in the earlier staging deployment notes.

## Current status

- The existing staging identity migration and Widget implementation are present.
  Do not reapply the identity migration or push all pending migrations.
- The prior deployment enabled SMS for one authorized test number only. The
  provider accepted requests, but the user reported no SMS receipt. No real
  OTP-authenticated session or real customer/owner/delivery RLS acceptance test
  has passed. Phone authentication was configured in the earlier staging work;
  configuration alone does not establish successful authentication.
- Android staging startup was previously verified. Full login, restart
  persistence, refresh and logout on the device remain unverified.
- The unknown-account login guard was successfully deployed to staging after
  the operator approved continuing with the existing MSG91 credentials. The CLI
  reported deployment success for `desii-widget-auth` on the exact staging
  project. This supersedes the earlier credit-related deployment block.
- The frontend now maps reviewed account errors to useful instructions. Other
  server/provider error details remain suppressed. A frontend bundle update is
  required for a device to receive this change.
- No production authentication, data or traffic changes are part of this work.
  The excluded COD migration remains untouched and unapplied.

## Credential rotation gate

The MSG91 authentication key disclosed in chat must be rotated by the operator.
Implementation approval is not confirmation that rotation has happened.
The operator subsequently explicitly requested reuse of the existing credential;
the staging work continues with that server configuration, but exposure remains
an unresolved security blocker. No credential values were retrieved or printed.
Hosted secret-name inspection confirmed all required Widget secret names exist;
that check does not establish provider authorization or delivery.

The user approved one new SMS attempt to the authorized number. The connected
RMX5268 Stage 1 app was opened with the existing staging Metro server on port
8091 and USB forwarding. The user was asked to use Create an account and report
the result, entering any received code only in the app. Receipt, verification,
and session creation are pending that result; no additional automatic send or
resend was performed.

1. Coordinate replacement of any production use of the same exposed key before
   revoking it; production changes require their own authorized operation.
2. Create/rotate the key through MSG91. Do not paste it into chat or source files.
3. Set `MSG91_AUTH_KEY` in the staging project's Edge Functions Secrets screen.
   Keep `MSG91_WIDGET_ID` matched to the intended Widget.
4. Confirm completion without sharing the value. A secret-name listing cannot
   prove that the replacement value is correct; controlled provider verification
   is required after separate real-SMS approval.
5. Never rotate `DESII_WIDGET_SESSION_SECRET` as part of provider-key rotation:
   existing bridge account credentials depend on that independent secret.

Other staging-only server settings are `DESII_OTP_DIGEST_KEY`,
`DESII_WIDGET_SESSION_SECRET`, `DESII_WIDGET_SMS_ENABLED`,
`DESII_WIDGET_TEST_PHONE_DIGEST`, and `DESII_AUTH_WEB_ORIGIN`.
Supabase supplies its service-role/database credentials server-side. No server
secret belongs in an `EXPO_PUBLIC_*` variable.

The scoped exposure audit found no matching literal credential additions in 45
reachable commits over the selected app/backend/docs/environment paths. This
does not certify remote history, ignored artifacts or distributed APKs.

## Implementation and identity rules

The Widget handler normalizes and validates requests, enforces test-phone and
rate gates, verifies the provider OTP and access token against the requested
phone, and consumes the challenge before session issuance. Session creation
uses supported Supabase Admin createUser and phone/password sign-in APIs with
a server-derived credential; no custom JWT is invented or password exposed.
This custom composition still requires security and live acceptance testing.

`desii_provision_identity` maps the signed Supabase Auth subject to an application
ID. New customers cannot create memberships. Legacy/privileged mappings require
trusted operator review; phone matching alone must not attach an owner account.
Existing Firebase paths remain for the preserved legacy runtime and must not
be removed or enabled as a staging fallback.

No new SQL is proposed until a demonstrated identity or policy gap requires it.
Role fixtures must use isolated staging identities and an isolated test shop,
with no copied production records. Do not create SMS-confirmed test fixtures and
then report them as real OTP success.

## Controlled acceptance sequence

1. Obtain operator confirmation of key rotation; deploy only the reviewed staging
   Widget function when command approval is available. No blanket migration push.
2. Inspect MSG91 request-level SMS delivery reports, Widget channel/default
   sender/template settings, account allowance, key restrictions and the server
   API's CAPTCHA/invisible-OTP restrictions. Record sanitized request references
   and delivery states, never codes or provider tokens.
3. Obtain separate SMS approval. Ensure the previous rate window has elapsed;
   do not bypass rate limits. Use Create an account for a genuinely new identity.
4. User enters the received code directly in the app. Verify the native Supabase
   session and stable application mapping without logging tokens.
5. Exercise wrong/expired OTP, resend limits, duplicate verification and network
   interruption. An ambiguous verification failure requires a new challenge;
   never replay a consumed provider token.
6. Verify app restart, foreground/background refresh, expiry, logout and revoked
   refresh tokens. Local SDK logout is not proof of global session revocation.
7. With trusted isolated customer/owner/delivery memberships, test real JWT RLS:
   customer owns only their records; owner-only operations reject customers;
   delivery sees only assigned workflows; revoked membership loses access;
   anonymous requests cannot provision identities or read protected data.
8. Keep real-SMS/device results separate from fixture-based unit/SQL tests.

## Isolated shop setup

At the user's request, `scripts/provision-staging-shop.mjs --apply-staging`
created `desi-bites-staging` in the staging project only. Coordinates use the
operator-supplied pickup location. Ordering and delivery remain disabled. No
menu, memberships, production customer data or payment records were imported.
`.env.staging` now selects that shop; Metro on port 8091 was restarted and the
separate Stage 1 app reloaded without clearing its session. Configuration
validation passed. Shop creation does not establish OTP or checkout readiness.

## Rollback procedure

The operator requested a larger staging OTP allowance. The explicit staging-only
operation `supabase/staging/increase_widget_send_allowance.sql` increased the
phone send-counter constraint to 10, and `desii-widget-auth` was redeployed with
10 sends per phone per hour. Hosted constraint readback confirmed the change.
The store default remains 5; only the exact staging runtime selects 10.
The 60-second cooldown, 5 verification attempts, 2 resends per challenge,
60 sends globally per hour and authorized-test-phone restriction remain active.
Existing counters were retained. Twelve focused tests passed, including sending
through the new limit and rejection of the eleventh attempt. No SMS was sent
as part of applying or verifying this configuration change.

To reduce the allowance again, deploy the previous 5-send runtime first. Do not
restore the old database constraint until all current counters are at most 5;
retain historical counts rather than resetting them to bypass limits.

Disable the staging SMS gate and stop using the staging build. Revoke staging
sessions through trusted Auth operations if required. Retain mappings, profiles
and audit records. Any database rollback needs explicit review of the existing
fail-closed rollback script; do not execute it automatically. Do not restore
Firebase as a staging fallback or touch production/COD objects.
