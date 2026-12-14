# December 4 staging authentication verification

Overall status: **PARTIALLY COMPLETE**. Real OTP acceptance remains blocked by
unresolved MSG91 delivery. No production readiness claim is made.

Branch: `repair/supabase-verification-dec15`.
Only hosted target: `wfjsjsmbesykvvbcsqft`.

## Changes in this approved batch

- Added `src/services/stagingAuthService.ts`, a Supabase-only staging login
  service with no Firebase Auth or legacy callable imports.
- Changed `src/context/AuthContext.tsx` to select that entry point for staging
  observation, OTP, profile-name updates and logout. Staging staff OTP also uses
  the Widget route; frontend audience fields do not grant server roles.
- Updated `src/screens/LoginScreen.tsx` to show accurate staging MSG91/Supabase
  wording and hide unsupported staging admin/delivery PIN links. Existing legacy
  login functionality is preserved outside staging.
- Added `scripts/verify-staging-rls.mjs`, an explicit opt-in hosted authorization
  test with real Supabase-issued sessions and isolated customer/owner/delivery
  fixtures. It never calls MSG91 or changes policies.
- Updated `scripts/verify-staging-widget-auth.mjs`: its no-SMS fixture test no
  longer incorrectly requires a stale local SMS gate to be disabled. The test
  never invokes an OTP endpoint and does not change the gate.

No new migration, policy, environment setting, native Android change, Edge
Function deployment or dependency update was applied in this batch. COD files
were not reviewed or changed. Production data, accounts and traffic were not
changed.

## Executed results

| Check | Result | Limit |
| --- | --- | --- |
| App TypeScript | Passed | Not a device workflow test |
| Focused auth, challenge SQL, identity SQL, storage, environment and native-runtime suites | 39 passed, 0 failed | Fixtures; not SMS delivery |
| Hosted staging RLS suite | 13 checks plus cleanup passed | Administrator-created test identities |
| Hosted Auth primitive test | Passed | Server-controlled Auth fixture; no OTP |
| Staging environment validation | Passed | Reports authenticationVerified=false |
| git diff --check | Passed before report addition | Final report also checked separately |
| Emulator login UI | Passed | Customer and staff wording verified; PIN links absent |
| Physical Android phone | Pending | ADB lists only emulator-5554 |

Hosted RLS assertions cover anonymous denial; customer profile/address/order
isolation; owner orders and unpublished catalog scoped to an authorized shop;
owner management RPC denial for an unrelated shop; delivery access only to
assigned orders; customer metadata and direct membership writes cannot escalate
privileges; cross-customer insert/update/delete attempts cannot alter data;
direct order insert/update/delete denial for app roles; immediate membership
revocation; refresh and global logout refresh-token revocation.

An initial cleanup failed because the delivery-assignment trigger generated
notification records with foreign keys to the fixture order. Cleanup was fixed
to remove only this run's notification references first. That run's four Auth
fixtures were removed, and subsequent complete runs passed cleanup, including
readback of removed shops/accounts. Fixture orders were cancelled and unpaid,
catalog records unpublished, shops disabled, and no device tokens registered.

The separate hosted Auth test verified native session issuance, repeated identity
stability, verified token retrieval, refresh, global logout, unassigned-user
membership isolation, anonymous provisioning denial and fixture removal.
These checks do not establish real MSG91 verification or device login success.

## Secrets and native runtime

The existing Stage 1 APK was reused; no prebuild or rebuild was necessary.
Metro remains the development bundle source on port 8091. USB-style forwarding
was configured for the emulator. Optional nearby-device access was declined.

APK and live Metro bundle scans compared three locally available server secrets:
`DESII_OTP_DIGEST_KEY`, `DESII_WIDGET_SESSION_SECRET`, `SEND_SMS_HOOK_SECRET`.
No matching values were found. No service-role JWT was detected in the runtime
bundle. A DEX string contained a PEM-format marker but no matching complete
PKCS8 PEM; a parser marker alone is not evidence of a bundled private key.

This is a scoped scan, not proof that every possible secret is absent. The
hosted MSG91 auth key value was unavailable locally and could not be compared.
Its earlier disclosure remains a rotation requirement before production.

## Remaining Firebase references

The staging AuthContext now selects the new staging entry point and does not
use Firebase custom tokens for authentication. The legacy `authService` files,
`firebaseSession` bridge, fallback customer/admin/staff adapters and native
Firebase dependencies remain for existing environments. FCM remains a separate
notification integration. The APK still packages existing Firebase modules;
this work does not claim complete removal from the repository or binary.

Some database helpers retain compatibility names such as `firebase_uid`, but
the staging identity migration resolves signed Supabase subjects through a
private identity map. Existing identities are not linked by untrusted phone or
frontend role input. Production account mapping was not performed.

## MSG91 evidence and remaining blockers

Earlier requests were accepted and appeared in Widget Logs, but the user
reported no SMS. The provided request ID could not be located in the provider
lookup. Final SMS delivery status and carrier failure reason remain unknown.
Neither accepted requests nor green verification icons establish delivery.
No new SMS was sent in this batch.

Provider dashboard/log access is required to match the exact Widget, recipient,
request timestamp and request identifier. Verify SMS enabled, available account
allowance and applicable default-template restrictions. The server Widget API
requires Invisible OTP and CAPTCHA disabled; their current saved settings have
not been independently verified. Avoid speculative code changes or repeatedly
sending OTPs before inspecting delivery details.

Pending real-device acceptance: OTP receipt, correct verification, resulting
Supabase mapping/session, restart persistence, refresh, logout, wrong/expired
codes, resend limits and interrupted-network recovery. Real owner/delivery OTP
logins also remain pending. Fixture-based authorization results above must not
be substituted for these tests.

## Optional work held for separate approval

Mappls 2.0.3 is installed but Android autolinking is gated by
`EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED=1`, which is unset in staging. Embedded maps
are optional for current authentication and customer flow; external map links
are separate. Inspect SDK credentials, package/signing restrictions and native
initialization before proposing enablement. No Mappls credentials were changed.

The last online Expo check recommended expo ~58.1.1, @expo/metro-runtime ~58.0.18,
expo-location ~58.0.24 and expo-task-manager ~58.0.15. These are patch updates,
but lockfile review and compatibility checks are still required. Location and
TaskManager changes would justify a new native build. None were installed here.

## Reproduction and next actions

```sh
npm run typecheck
node --test tests/widgetAuth.test.mjs tests/widgetAuthStore.sql.test.mjs tests/supabaseAuthCore.test.mjs tests/supabaseAuthIdentity.sql.test.mjs tests/secureSessionStorage.test.mjs tests/supabaseEnvironment.test.mjs tests/stagingNativeAuth.test.mjs
node scripts/verify-staging-rls.mjs --run-staging-rls
node scripts/verify-staging-widget-auth.mjs --run-staging-auth-primitive-test
node scripts/with-environment.mjs staging --check
git diff --check
```

Hosted tests require the signed-in CLI to access staging. They create and remove
only their isolated fixtures. Never redirect revealed credential output to logs.
Resolve MSG91 delivery reports and rotate the disclosed key, then coordinate
one real OTP attempt with the operator entering the code directly in the app.
Reconnect a physical phone for physical-device acceptance. Retain the release
gate until genuine authentication acceptance passes.
