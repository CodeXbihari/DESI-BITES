# MSG91 default OTP Widget: staging configuration and verification

Target: `wfjsjsmbesykvvbcsqft` only.
Branch: `repair/supabase-verification-dec15`.

## Confirmed code configuration

The active `desii-widget-auth` function uses the server Widget API, not the
template-based SendOTP endpoint. Send requests contain only Widget ID and the
country-code-prefixed identifier. Retry and verify requests use the provider's
request ID. Staging supplies the Auth Key in the server request header; it does
not use a frontend Widget token.

No custom sender ID, SMS template, DLT Entity ID or DLT Template ID is supplied by
this flow. `MSG91_OTP_TEMPLATE_ID` is not required for it. The older
`desii-send-sms` hook remains unused by this route and fail-closed without its
separate template configuration. No hook or Auth setting was changed here.

The existing secure session exchange is preserved: backend verifyOtp, backend
verifyAccessToken, verified-phone match, atomic challenge consumption, supported
Supabase Auth session issuance, then the private application identity mapping.
Provider tokens, server passwords and service-role keys are not returned to the
frontend. Existing backend rate/expiry/replay protections remain unchanged.

## Provider dashboard configuration

Use MSG91's default sender and default OTP template with the SMS channel enabled.
The default configuration does not require customer-owned sender/template/DLT
registration. Custom sender, template or routing selections are a separate
configuration and billing path.

For this server Widget API, disable CAPTCHA validation and Invisible OTP.
Verify the Widget subscription allowance and monthly cap; checking only the SMS
wallet is insufficient. Do not increase a paid cap or purchase a plan without
operator authorization.

The operator confirmed all these settings and available allowance during this
batch. This is operator confirmation, not an independent dashboard inspection:
browser access returned 'browser access host is unavailable'. The source code
does not expose the provider's saved sender/template settings, so absence of
custom fields in API requests alone cannot prove the dashboard uses defaults.

The provider Widget may be shared with another environment. Do not change a
shared Widget's settings under staging-only authorization. Both projects have
a Widget-ID secret, but the attempted metadata comparison did not independently
establish whether their Widget IDs differ. No dashboard or production change
was performed.

## Secrets

Keep `MSG91_AUTH_KEY` and `MSG91_WIDGET_ID` in staging Edge Function secrets.
Keep `DESII_OTP_DIGEST_KEY`, `DESII_WIDGET_SESSION_SECRET`, test-phone restriction
and SMS gate server-side. Never put server credentials in `EXPO_PUBLIC_*` values.
The previously disclosed Auth Key still requires rotation before production;
the operator's existing instruction permits its reuse for staging tests.

## Executed tests

`tests/msg91WidgetContract.test.mjs` adds eight provider-contract tests using
test-only fetch fixtures. No real SMS is sent by these tests. They verify:

- Send has no custom sender/template/DLT fields; Auth Key is not in the URL/body.
- Retry uses the Widget request ID and never switches to SendOTP.
- OTP verification requires independent provider access-token verification.
- A different verified phone cannot authenticate the requested number.
- Wrong/expired codes and missing request IDs cannot progress to authentication.
- Rate-limit/timeouts fail without automatic retries; public handler tests
  separately verify suppression of private diagnostics.
- Malformed successful responses cannot be treated as accepted sends.

The combined provider-contract, Widget handler, actual challenge SQL and session
adapter suites passed: **31 tests, zero failures**. TypeScript, staging
environment validation and diff checking also passed. The validator correctly
retains `authenticationVerified=false`.

## Controlled acceptance test

The user approved one real staging OTP test. The physical RMX5268 phone
reconnected through ADB. The existing `com.desi.app.stage1` app was opened using
staging Metro on port 8091 with USB forwarding; no APK rebuild or native edits.

The operator was asked to select Customer / Create an account, use the approved
number ending 0067, request one code and enter any received code directly in the
app. SMS receipt, valid verification and resulting session are pending the
operator's result. No separate backend send was made, avoiding an OTP challenge
that the app could not subsequently verify.

Do not send another message or inspect the phone while the operator enters the
code. After control is returned, verify signed-in identity and restart/logout
behavior without recording tokens or OTPs. If delivery fails, match that exact
request to the Widget's detailed SMS delivery status. Earlier request acceptance
and an unresolvable request ID do not establish the carrier failure reason.

## Scope and references

### Subsequent physical-device failure and safe diagnostics

The operator supplied a physical-device screenshot showing the frontend's
verification-service failure message, which maps to backend HTTP 502. The
existing handler returns that response when the provider operation throws;
the screenshot cannot distinguish a provider rejection from a timeout.

Added fixed-category `WidgetProviderFailure` diagnostics and deployed only
`desii-widget-auth` to staging. Logs contain phase, HTTP status and a fixed
category such as provider authorization, unsupported settings, allowance,
rate limit, network failure, timeout or malformed response. Raw provider
messages, phone numbers, OTPs, request IDs and tokens are excluded. Public
responses remain generic. The shared helper was updated locally; the legacy
production function was not deployed.

Thirty-two focused tests and TypeScript passed. The first test execution
encountered unsupported Node type-stripping syntax in the new error class;
the class was corrected and the subsequent run passed. No acceptance success
is inferred from these fixture tests.

The operator approved one additional attempt through the app and will enter
any received code there. No automated SMS send was made. Safe log inspection
will determine whether a diagnostic is recorded; until then the provider's
actual failure category remains unknown.

After the authorized app attempt, the supported staging function-log query
recorded `phase=send`, `reason=provider_rejected`, `httpStatus=200`. This proves
the provider returned a response that failed the expected success contract; it
does not prove SMS submission or receipt. The current category covers a
non-success provider response or an unexpected success-message shape. The exact
provider error text is deliberately not logged, so a specific configuration
failure is not yet established. The operator was asked for the latest MSG91
request-detail status/error without credentials or OTPs. No automatic retry was
performed.

The next diagnostic revision added fixed-vocabulary hints (all numbers,
identifiers and unknown words discarded). Thirty-three focused tests and
TypeScript passed; only the staging Widget function was deployed. One controlled
diagnostic attempt returned HTTP 502. Its server log recorded
`reason=provider_widget_configuration`, `httpStatus=200`, `messageKind=string`,
`hints=[not,allowed,widget]`. This narrows the failure to permission/configuration
for the selected Widget. It is not evidence of an SMS delivery/carrier failure.
The dashboard was subsequently inspected read-only. It showed the SMS channel
using “Use Default Configuration”; the widget subscription is active, and the
Server Side Integration screen has an Auth Key selected. CAPTCHA and Invisible
OTP were off. This confirms the selected widget settings, but does not establish
that the key used by the deployed function has permission to use that widget.
The API request shape matches MSG91's documented server API. An HTTP 200 with an
error JSON body is still a provider rejection; no SMS acceptance or delivery is
inferred. Do not fix this by changing phone formatting, rate limits or verification.

MSG91 also supports a Widget-specific `tokenAuth` credential in the request body
for send/retry/verify; `verifyAccessToken` continues to use the selected server
Auth Key. The Edge Function now accepts optional `MSG91_WIDGET_TOKEN_AUTH` from
its server environment, and provider contract tests confirm it is never returned
to the client. This optional credential has not been provisioned in staging and
the updated function has not been deployed. Current staging still uses the Auth
Key path and will continue to fail until MSG91 authorizes that key for the Widget
or the Widget token path is configured.

Operator action: create or obtain a Widget-specific token from MSG91's Tokens
section and place it only in staging Edge Function Secrets as
`MSG91_WIDGET_TOKEN_AUTH`; retain `MSG91_AUTH_KEY` for access-token validation.
Do not post either credential in chat or source files. Once the staging secret is
present, deploy only `desii-widget-auth` to staging and run one controlled OTP
attempt. If MSG91 still returns “not allowed widget”, ask MSG91 support to confirm
the account/subaccount's Widget authorization. The Widget ID and Auth Key appear
to be shared between staging and production, so do not change either shared
value or the Widget configuration under staging-only authorization. Stop
repeated sends until the provider permission is fixed.

The initial batch added contract tests and documentation. No runtime change was
needed merely to omit custom SMS fields: staging already omitted them. The
subsequent failure prompted the diagnostic runtime change and staging deployment
described above. Production, COD migrations, native Android files and unrelated
features were not modified.

- [MSG91 default Widget configuration and subscription](https://msg91.com/help/sendotp/how-to-integrate-the-new-login-with-otp-widget/msg91-otp-widget-subscription-)
- [MSG91 Widget API and server restrictions](https://docs.msg91.com/otp-widget)
