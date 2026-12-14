# Staging MSG91 Widget authentication — 4 December 2026

Implemented on `repair/supabase-verification-dec15` in the main repository.
Staging only: `wfjsjsmbesykvvbcsqft`.

## Subsequent authorized SMS and Android test

The user approved real SMS and Android testing and supplied a test number ending
0067. SMS is now enabled **only for that number**, using a keyed server-side
`DESII_WIDGET_TEST_PHONE_DIGEST` allowlist. Missing/mismatching digests are denied
before reserving budget or calling MSG91. Other staging numbers remain blocked.
The earlier disabled-SMS statements below describe the initial deployment.

The separate Stage 1 APK rebuilt successfully with JDK 17 using
`:app:assembleStage1 -PreactNativeArchitectures=arm64-v8a`. SecureStore appears
in generated native module registration. APK identity `com.desi.app.stage1` and
signature verification passed. Size: 83,517,238 bytes; SHA-256:
`a2f065dcbb336f39f58b456ab1716dd4da0f56e8ebfa59f4ed5d8ad90585b5d3`.
This is a debug development APK requiring Metro, not a final release APK.

Streamed ADB installation failed with `INSTALL_FAILED_VERIFICATION_FAILURE`;
standard `adb install --no-streaming -r` succeeded without disabling device
security. It is installed on the connected RMX5268 physical phone. Existing
production package/data was not changed or installed over.

Staging Metro runs separately on port 8091, forwarded over USB. The approved
staging bundle selects the existing customer app instead of the emulator test
harness. A prior JS guard rejected every Stage 1 package in hosted staging;
it now verifies native Stage 1 identity and the exact staging endpoint and
rejects the production package, unknown native runtime and customer emulator
mode. The old emulator flow remains available in its explicit environment.
No native source files, application IDs or prebuild regeneration were changed.

The staging app launched to its login screen on the physical phone. The
provider accepted a real OTP request (server challenge is pending with a
provider request ID); this does not prove receipt or successful verification.
The user confirmed no SMS arrived. The inspected requests used Login
(`allow_signup=false`), but staging has no account yet. At the latest check,
there were zero Auth users, identity mappings, customer profiles and shop
memberships. Real login remains unverified. The user has reached the 5-request
per-phone hourly cap, so do not retry until MSG91 delivery logs are inspected and
the provider cooldown expires.

The Widget account-existence guard was added locally and its focused tests pass:
login for an unknown, unbridged, banned, unconfirmed or MFA-protected account is
rejected before SMS budget reservation/provider call. The function deployment
could not be completed because the command approval system reported the
workspace is out of credits and rejected the deployment attempt. The hosted
function therefore still has the previous version until deployment is allowed.
No workaround was attempted.

The MSG91 Widget Logs API lookup could not diagnose delivery yet: the initial
report query used an end date after the provider's UTC day boundary and MSG91
returned “End date cannot be a future date.” Correcting that query was blocked by
the same out-of-credits approval review. Check MSG91 → OTP → OTP Widget/SDK → Logs,
select the relevant request in the SMS channel, and view its detailed status.
MSG91 notes that default-template failures may only appear in the request detail.

Follow-up local tests: Widget auth unit suite 10 passed, zero failures; earlier
focused auth/SQL suite 34 passed. App type checking passed before the latest
guard edit; Deno type check was running at the time of the deployment-review
block. RLS remained enabled. Production and the excluded COD migration remain
untouched.

## Flow and deployment

Phone entered in existing UI → staging `desii-widget-auth` → MSG91 Widget
send/retry → user enters code → backend calls Widget verifyOtp and
verifyAccessToken → verified identifier must equal the challenge's phone →
atomically consume the challenge → establish native Supabase Auth session →
SDK stores/refreshes the session → existing server identity mapping → RLS and
shop memberships control customer/owner/delivery access.

Endpoint: `https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-widget-auth`.
Gateway JWT checking is disabled because the endpoint serves unauthenticated
login. It grants no access without backend OTP and identifier verification.
All provider calls are currently blocked by `DESII_WIDGET_SMS_ENABLED=false`.

MSG91's default Widget SMS configuration does not require the customer's own
DLT registration. This implementation uses the Widget API with the server auth
key and Widget ID. It does not require `tokenAuth` or `MSG91_OTP_TEMPLATE_ID`.
The shared provider module also preserves the existing production bridge's
optional tokenAuth behavior; that production function was not redeployed.

Supabase does not automatically accept MSG91's token as an Auth session. The
exchange uses documented Admin createUser and phone/password signInWithPassword
APIs after independent verification. New bridge accounts have confirmed phones,
a private HMAC-derived high-entropy password and a trusted app_metadata marker.
Only access/refresh tokens are returned. No private signing key or server
password is sent to the app. This is a custom composition of supported APIs,
not a native MSG91 Supabase provider or a fabricated JWT.

Public Supabase signup is disabled; only the verified backend's Admin API can
create these staging accounts. Existing accounts from other login methods,
unconfirmed/banned accounts and verified MFA accounts are rejected instead of
having passwords, metadata or permissions overwritten. Future legacy identity
linking requires operator review; this implementation does not auto-link owners
or delivery agents by phone. Staging currently has no imported accounts.

## Security and configuration

- Existing private challenge/budget tables reused; no additional SQL migration.
- Atomic leases, phone-bound random challenge IDs, 5-minute challenge expiry,
  60-second resend cooldown, 5 verification attempts, 2 resends, 5 sends per
  phone/hour and 60 total/hour. Invalid attempts persist. Successful challenges
  are consumed once before session issuance; ambiguous provider failures
  invalidate the challenge rather than blindly replaying a send.
- Provider request IDs remain server-side. Challenge storage contains keyed
  phone digests, not phone numbers, OTPs or provider access tokens.
- UI session installation rejects a late Widget response after logout.
- RLS and identity mapping remain enabled; client role fields are ignored.
- Exact web origin allowlist, bounded request body and no-store responses.
  Current staging preview origin: `http://localhost:8081`. Another preview or
  hosted origin must be explicitly configured server-side before browser use.
- Server secrets installed: `MSG91_AUTH_KEY`, `MSG91_WIDGET_ID`,
  `DESII_OTP_DIGEST_KEY`, `DESII_WIDGET_SESSION_SECRET`,
  `DESII_WIDGET_SMS_ENABLED`, `DESII_AUTH_WEB_ORIGIN`.
  Supabase supplies service-role/database credentials server-side.
- Private generated settings remain in ignored, mode-0600 `.env.staging.server`.
  Never copy it into an Expo public environment or bundle. The user-provided
  auth key is hosted only; its temporary upload file was removed earlier.
- Do not rotate the session derivation secret blindly: existing bridge account
  passwords depend on it. Coordinate any rotation/account recovery server-side.
  Changing a bridge account's password through another Auth method will require
  reviewed recovery; the OTP backend deliberately does not overwrite it.
- The old signed Send SMS hook remains as a fail-closed guard for the unused
  native Supabase SMS route. The Widget flow does not call that hook.

## Verified, with limits

- Final focused run: 45 tests passed, zero failures. App TypeScript and Deno
  checks passed. Final hosted audit confirmed zero Auth users, mappings and OTP
  challenges; RLS remained enabled and the excluded migration remained absent.
- Local tests exercise actual challenge PostgreSQL SQL using PGlite and fixtures:
  cooldown, budgets, attempt limits, lease conflicts, request binding and replay.
- Unit tests cover invalid/expired responses, verified-phone binding, no role
  escalation, no account duplication, protected legacy/MFA accounts, provider
  failures, logout races and SDK session installation. Provider responses are
  fixtures in these tests, never a fallback in the deployed app.
- Hosted native Auth primitive test passed using a temporary admin-created
  fixture: session creation, repeated identity stability, token verification,
  refresh, global logout refresh-token revocation, no shop memberships and
  anonymous identity-provisioning denial. The fixture was removed. This test
  intentionally bypasses MSG91 only in the test harness and does not establish
  that a real OTP has worked.
- Hosted endpoint: GET 405; malformed request 400; unapproved origin 403;
  allowed preview preflight 204; valid send request 503 while SMS gate is off.
- App TypeScript and Deno Edge Function type checks passed.
- No real SMS, genuine end-to-end Widget verification or Android rebuild/device
  test has been performed. Owner/delivery access with real Widget-authenticated
  sessions remains unverified. No production-readiness claim is made.

Repeat the no-SMS Auth primitive test with
`node scripts/verify-staging-widget-auth.mjs --run-staging-auth-primitive-test`.
It obtains staging server credentials in memory without printing them and
creates/removes an isolated Auth fixture. Never redirect private SDK responses
or key-list output into a report.

## Next actions, under separate real-SMS approval

1. In MSG91, check this Widget's SMS channel is enabled with the default sender
   and template and the account has available subscription allowance/credits.
   Match OTP length to the existing six-digit UI. For MSG91's server Widget API,
   check its documented CAPTCHA/invisible-OTP restrictions in Widget settings.
   Verify auth-key permissions and any IP restrictions for Supabase requests;
   these provider dashboard settings have not been inspected.
2. Enable the staging SMS server gate and update the local readiness flag only
   after explicit approval. Keep the private local backup consistent. Restart
   Expo using the staging launcher. Current launcher intentionally blocks sends
   until that approval; no mock login or native SMS fallback exists in staging.
3. Test actual signup, login, resend, wrong/expired OTP, repeated verification,
   restored sessions, refresh and logout. Verify genuine customer/owner/delivery
   RLS access. SMS traffic is subject to MSG91 account limits and charges.
4. Rebuild the separate Android staging app later; SecureStore is a native
   dependency. No native files or application IDs were modified by this work.
5. Configure edge abuse protection appropriate for release. Origin checks and
   rate budgets do not establish app/device authenticity or prevent quota
   exhaustion by determined attackers. No Firebase App Check was introduced.

## Production and rollback

No production configuration, data, traffic or Edge Function deployments changed.
The COD migration was not opened, modified, applied or deployed. The staging
database still has 20 migrations and 40 application tables with RLS.

For an approved rollback, disable the Widget SMS gate and stop staging launch.
If Auth access must also be revoked, disable the staging phone provider and
apply the separately reviewed fail-closed identity rollback. Retain all identity
mappings, profiles and audit records. Do not restore Firebase as a staging login
fallback or delete production data.

References: [MSG91 default Widget configuration](https://msg91.com/help/sendotp/how-to-integrate-the-new-login-with-otp-widget/msg91-otp-widget-subscription-),
[Widget API](https://docs.msg91.com/otp-widget),
[access-token verification](https://docs.msg91.com/en/otp-widget/verify-access-token),
[Supabase createUser](https://supabase.com/docs/reference/javascript/auth-admin-createuser),
[Supabase signInWithPassword](https://supabase.com/docs/reference/javascript/auth-signinwithpassword).
