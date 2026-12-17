# Supabase Auth email OTP cutover

## Current application flow

Customer, owner, and delivery sign-in use Supabase Auth email OTP. The app calls `signInWithOtp`, verifies the code with `verifyOtp`, persists/refreshes the Supabase session, and signs out locally through Supabase Auth. MSG91's OTP Widget and Firebase custom-token auth are no longer used by this flow.

Firebase remains only for separate services such as FCM push delivery. It is not an authentication provider for the application flow. Firebase Messaging still needs its public Firebase client configuration and platform setup; no Firebase Auth ID token is sent to Supabase.

## Sending Auth email through MSG91

Supabase Auth sends the email and owns OTP verification/session issuance. To use MSG91 as the mail carrier, configure MSG91 SMTP in the Supabase project's Authentication → SMTP settings. MSG91's Widget ID, Widget Token Auth and Auth Key are not SMTP credentials and must not be put in the Expo `.env` file or used by this Supabase Auth flow.

1. In MSG91 Email, verify a sending domain/subdomain and publish the exact SPF, DKIM, and other DNS records MSG91 supplies.
2. In MSG91 Domain Settings, enable SMTP and obtain the SMTP host, username, port, and password. Use a domain/from address verified by MSG91.
3. In Supabase Dashboard → Authentication → SMTP Settings, enable custom SMTP and enter those server-side SMTP values plus a verified sender address/name. Do this separately in staging and production.
4. In Supabase Dashboard → Authentication → Email Templates, configure the email OTP template to show `{{ .Token }}`. The app expects a six-digit code, not a magic-link click.
5. In Authentication → URL Configuration, configure the correct site/redirect URLs for each environment. Set rate limits appropriate to your provider and monitor delivery/bounce logs.
6. Test only with an authorized staging inbox first. Supabase accepting the request does not prove inbox delivery; verify the message arrived and check provider logs.

MSG91 SMTP setup guide: https://msg91.com/en/help/transactional-email/how-to-use-smtp-in-msg91

## Expo environment files

Copy one environment template to the local `.env` file and fill the publishable key for that exact project:

- `config/environments/development.env.example` for local Supabase
- `config/environments/staging.env.example` for `wfjsjsmbesykvvbcsqft`
- `config/environments/production.env.example` for `cxqulxxpaorglpwowaoq`

Required client variables are `EXPO_PUBLIC_DESII_ENVIRONMENT`, `EXPO_PUBLIC_AUTH_MODE=supabase`, `EXPO_PUBLIC_DESII_BACKEND=supabase`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `EXPO_PUBLIC_DESII_SHOP_ID`. Supabase publishable keys are public client identifiers. Never put the Supabase service-role key or SMTP password in an `EXPO_PUBLIC_*` variable or APK.

## Database identity and roles

The app's existing orders, profiles, and shop memberships use historical application UIDs, while Supabase Auth uses UUID subject IDs. The prepared SQL maps a verified Supabase Auth UUID to an existing app UID so those records and memberships remain attached:

- Staging SQL: `supabase/staging/20261205000100_supabase_email_auth_identity.sql`
- Production plan: `supabase/operations/production_supabase_email_auth_identity.sql`

Both files are intentionally outside `supabase/migrations`; do not run `supabase db push` to apply them. Review and apply to staging explicitly first, then validate RLS and existing customer/owner/delivery identities. The provisioning RPC only creates a new customer identity. It never assigns owner/delivery membership. Existing accounts require an operator-verified identity-map row before their Supabase email identity can access historical records or staff features. Do not match accounts by email alone unless ownership is verified.

For an existing mapped account, provisioning also returns its previously stored phone from `desii_private.firebase_phone_accounts` as contact data. That phone is not an authentication factor. New email-only customers do not yet have a separate contact-phone field; add one if staff must call them.

The COD migration remains excluded and unapplied. Do not run a command that applies every pending migration.

## Current verification and limitations

- Source typecheck passed after the application client cutover.
- No hosted schema, Auth settings, SMTP, or Edge Functions were changed in this code pass.
- No real OTP email was sent or received during this pass.
- Production is not ready for sign-in cutover until its identity SQL is reviewed/applied, SMTP/template is configured, legacy users are mapped safely, and real customer/owner/delivery RLS tests pass.
- Staging SQL is prepared but not applied here. The current backend will reject email sessions until it is applied.
- FCM continues to use Firebase Messaging separately; push delivery still requires its existing server-side FCM dispatcher configuration.

## Production recheck — 16 December 2026

The statements above describe the earlier preparation pass. A read-only check of production now confirms that `desii_private.auth_identity_map` exists with RLS enabled and no client policies, the verified Supabase subject and provisioning functions exist, authenticated users can call the provisioning RPC, and anonymous users cannot. The identity SQL is present in production even though it is intentionally outside the tracked migration ledger. This confirms schema presence only: SMTP settings, actual OTP inbox delivery, new-customer sign-in, existing-account mapping, session refresh/logout, and customer/owner/delivery RLS acceptance have not been verified in production. Do not reapply the SQL or run `db push` to apply the intentionally excluded COD migration.
