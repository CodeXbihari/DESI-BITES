# Staging authentication deployment — 4 December 2026

**Superseded provider requirement:** the user has no DLT registration and uses
MSG91 Widget defaults. The active staging flow is now the Widget exchange;
`MSG91_OTP_TEMPLATE_ID` is not required for it. See
[Widget deployment and remaining checks](staging-msg91-widget-2026-12-04.md).
The SendOTP-template instructions below describe the earlier hook deployment.

Branch: `repair/supabase-verification-dec15`.
Only target: `wfjsjsmbesykvvbcsqft` (Desi Bites Staging).

## Applied and verified

- Applied only `supabase/staging/20261204000100_supabase_auth_identity.sql`,
  together with its migration history entry in one transaction.
  SHA-256: `392e810f422d97969a77bd110bac031fd9e5c3fe0d83aefe029ba99ef1649eb7`.
- Hosted staging now has 20 recorded migrations and 40 application tables,
  all with RLS enabled. No Auth users, identity mappings or SMS delivery records
  existed after deployment checks. No production customer data was copied.
- Added private identity mappings and a private SMS delivery ledger. Existing
  business IDs remain stable. New verified Supabase customers receive an
  idempotent mapping; owner/delivery permissions cannot be self-assigned.
- Deployed only `desii-send-sms`, with gateway JWT verification disabled because
  the pre-login endpoint verifies Standard Webhooks HMAC signatures itself.
  Endpoint: `https://wfjsjsmbesykvvbcsqft.supabase.co/functions/v1/desii-send-sms`.
- Installed independent staging `SEND_SMS_HOOK_SECRET` and
  `DESII_OTP_DIGEST_KEY`. Their local backup is `.env.staging.server`, ignored
  by Git and permission mode 0600. Never bundle it in frontend builds.
- Configured the signed Send SMS hook in staging Auth. Config diff verifies the
  declared settings match; the API masks the signing secret, so its stored value
  cannot be read back. A correctly signed direct request reaches the handler.
- SMS OTP length: 6; expiry: 300 seconds; minimum resend interval: 60 seconds.
  Phone login remains disabled until provider configuration is complete.
- Configuration is isolated in `config/supabase/staging-cli/supabase/config.toml`.
  The main production-linked Supabase config was not pushed.

## Tests

- Final focused run: 33 tests passed, zero failures. App TypeScript checking
  passed. Staging environment validation passed and correctly reports
  `authenticationVerified: false`.
- Local hook and PostgreSQL authorization tests cover signature rejection,
  expiry, duplicate-event handling, provider failure, identity idempotency,
  owner/delivery isolation, private-table denial, banned/unconfirmed users,
  membership revocation and fail-closed rollback. These use local test fixtures,
  not real authenticated staging sessions or real SMS.
- Hosted unsigned request: 401. Hosted invalid signature: 401.
- Hosted correctly signed empty payload: 503, expected while MSG91 configuration
  is absent. Diagnostic requests contained no phone or OTP; they cannot send SMS.
- Hosted ledger still had zero delivery records after checks.
- Real OTP receipt/verification, real sessions, and Android rebuild/device
  testing were explicitly deferred. No end-to-end login claim is made.
- Earlier full repository run: 202 tests, 197 passed, 1 failed, 4 skipped.
  Existing `productionExportSecrets.test.mjs` failure remains a release blocker
  outside this staging-only deployment; this report does not declare readiness.

## MSG91 blocker and exact next steps

Update: the user supplied the MSG91 auth key, which was uploaded to staging as
`MSG91_AUTH_KEY` and verified by secret name only. The temporary upload file was
deleted. `MSG91_OTP_TEMPLATE_ID` is still absent; phone login remains disabled
and no real SMS was requested. Production was not changed.

Production exposes the names `MSG91_AUTH_KEY` and `MSG91_WIDGET_ID`, but no OTP
template secret. Supabase secrets APIs cannot export their stored values.
No usable local provider-secret copy was found. The user authorized reuse of
the production MSG91 account. That authorization does not make its values
retrievable.

1. Sign in to MSG91, open **OTP → Templates**, and copy the OTP template ID.
   The OTP Widget's default template/Widget ID is not a SendOTP template ID.
   If no OTP template exists, create one with the `##OTP##` variable and complete
   the provider's applicable approval requirements.
2. In the **staging** Supabase project's **Edge Functions → Secrets**, add
   `MSG91_AUTH_KEY` using the existing MSG91 account's auth key, and
   `MSG91_OTP_TEMPLATE_ID` using that OTP template ID. Never send the auth key in
   chat or put it in an `EXPO_PUBLIC_*` variable.
3. Verify both secret names exist. Then enable staging phone Auth using the
   isolated config, previewing its diff and targeting the exact staging ref.
   Do not use the main config or run a blanket migration push. Update readiness
   flags only after verification.
4. Separately authorize a real SMS test and Android rebuild. Verify valid,
   invalid and expired OTPs, resend behavior, sessions, refresh, logout and RLS
   with genuine staging Auth sessions before any production authentication change.

References: [MSG91 SendOTP](https://docs.msg91.com/otp/sendotp),
[Supabase Send SMS hook](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook).

## Safety and rollback

No production writes, production deployment, real SMS requests, Android native
regeneration, or Android rebuilds were performed. The excluded migration version
`20261202000500` remains unapplied; its file was not reviewed or changed.

`supabase/staging/rollback_supabase_auth_identity.sql` is a separate, unapplied
fail-closed rollback. With explicit rollback approval, disable staging phone Auth
and the SMS hook and apply that script only to staging. It denies mapped access
while retaining Auth users, mappings, profiles and audit records. It does not
restore Firebase authentication or delete data.
