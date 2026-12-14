# Temporary staging demo authentication

This is an explicitly authorized test harness for Supabase project `wfjsjsmbesykvvbcsqft`. It does not implement MSG91 Email OTP, which remains Day 6 work. Do not deploy these SQL operations or demo frontend configuration to production.

## Architecture and credentials

Supabase Auth Admin API creates six synthetic email/password accounts. Admin-confirmed `.invalid` email addresses are test identities; no inbox ownership or email delivery is claimed. Supabase `signInWithPassword` issues genuine sessions. The existing secure session storage, provider user validation, refresh/logout adapter and `desii_provision_identity` RPC remain the application session path. The private identity map retains application IDs, while shop memberships remain the role authority. No role comes from account selection or user metadata.

| Demo | Existing/new app UID | Role | Shop |
|---|---|---|---|
| Customer 1 | qa3-customer-a (reused) | Customer | Customer catalog defaults to qa3-restaurant |
| Customer 2 | qa3-customer-b (reused) | Customer | Customer catalog defaults to qa3-restaurant |
| Restaurant Owner 1 | qa3-owner (reused) | Owner | qa3-restaurant |
| Restaurant Owner 2 | qa3-owner-b (new) | Owner | desi-bites-staging |
| Delivery Agent 1 | qa3-agent (reused) | Delivery | qa3-restaurant |
| Delivery Agent 2 | qa3-agent-b (new) | Delivery | desi-bites-staging |

Random 240-bit test passwords are saved only in ignored `.env.staging.demo-accounts.json` with mode 0600. Open that file locally to obtain an account password; do not paste it into chat or commit it. Existing provisioning reuses these exact provider users and never resets passwords, reassigns conflicting identities, or renews expiry automatically. Losing this file requires an explicitly reviewed password reset for these synthetic users. Service-role keys are obtained only inside the trusted provisioning process and never saved or exposed to Metro.

## Launch and provision

Accounts are already provisioned. From the main repository:

```sh
npm run start:staging -- --demo-auth --port 8104
```

Use the separate `com.desi.app.stage1` development client. For a connected test device, reverse port 8104 with ADB and open the Expo development-client URL printed by Metro. A fresh staging build can be requested with:

```sh
npm run android:stage1 -- --demo-auth --port 8104
```

If recreating the harness on this exact staging project is necessary, the explicitly guarded operation is:

```sh
node --experimental-strip-types scripts/provision-staging-demo.mjs wfjsjsmbesykvvbcsqft --apply-staging
node --experimental-strip-types scripts/verify-staging-demo.mjs
```

Never use automatic pending migration application. Temporary SQL is outside `supabase/migrations`; COD is excluded. Do not copy production users or orders into staging. Existing shop ordering/delivery feature flags remain unchanged.

## Isolation

Frontend opt-in requires environment=staging and the exact staging URL; Android Expo metadata must identify the existing separate stage1 application. App configuration rejects demo activation for a production target. Metro resolves demo login and tenant context imports to the ordinary login and empty context when the demo flag is absent. Non-demo exported bundles are checked for absence of demo account addresses, banner and password UI implementation. Production login screen itself is unchanged.

Backend admission requires a correctly signed staging issuer, authenticated audience/role, nonanonymous/nonbanned provider user, confirmed synthetic email, an existing trusted app identity map, and an enabled private demo allowlist entry whose expiry is in the future. Entries expire seven days after creation. Existing phone-based admission remains intact. The allowlist has RLS enabled with all frontend privileges revoked. Selecting another account or shop cannot grant database membership. Production REST rejected a genuine staging access token with HTTP 401; no production auth/configuration change was made.

Supabase's provider controls password authentication and its provider rate limits. UI state never substitutes for backend authorization. Logout clears the client session and revokes its refresh token; an already issued JWT can remain cryptographically valid until its normal expiry, as with standard Supabase sessions. No instant access-token revocation claim is made. Expired/disabled demo allowlist admission is denied by the application identity helper immediately.

## Disable / Day 6 removal

1. Before switching test sessions, sign out on each device.
2. Run `node scripts/disable-staging-demo.mjs wfjsjsmbesykvvbcsqft --apply-staging` through the trusted server environment. It disables demo application admission, checks each synthetic user and bans only these demo provider accounts. It preserves records and identity maps.
3. For full phone-baseline helper restoration, explicitly review and apply `supabase/staging/disable_temporary_demo_auth.sql` to this staging project only. Do not apply it after the Day 6 identity helper is deployed; compare the active definition first to avoid overwriting newer work. Do not drop users, maps or referenced records automatically.
4. Stop the demo Metro process and relaunch without `--demo-auth`; the ordinary login returns. Clear the public demo flag from any build configuration. Production already defaults to exclusion.
5. After verified Day 6 login acceptance and explicit review, remove `src/staging/demoLoginEntry.tsx`, `demoPolicy.ts`, `shopContext.ts`, provisioning/verification/disable scripts and associated tests/temporary SQL. Remove the App demo-entry indirection, Metro branches, noStagingShop stub, adapter context hook and launcher opt-in. Preserve the generic provider-session validation only if still used. Keep audit evidence and historical migrations.
6. Re-run real role/ownership tests using Day 6 sessions, token lifecycle and all build/export safeguards. Do not transplant demo IDs or credentials to production.

## Evidence and remaining gates

See `docs/staging-demo-provisioning.json`, `docs/staging-demo-hosted-results.json`, `docs/staging-demo-database-checks.json`, `docs/staging-demo-bundle-isolation.json`, `STAGING_DEMO_REPORT.md` and `DEVICE_TEST_REPORT.md`. Hosted tests are genuine requests, separate from automated unit totals. Emulator Customer 1 reached the protected profile and customer home; home reported delivery unavailable because the staging flag remains false. The screen did not visibly establish populated menu item cards. Empty order reads do not establish checkout, kitchen, assignment or completed delivery. No order, payment, refund, notification or MSG91 request was performed. Token expiry elapsed-time testing and protected physical-device workflows remain open.

## Day 3 continuation update — December 5, 2026

The qa3-restaurant synthetic shop is enabled in staging only for Day 4 quote tests: 3 km radius, ₹200 delivery minimum and ₹0 delivery fee. The separate desi-bites-staging shop remains closed; production flags were not changed. Six hosted quote checks passed without creating orders or attempting payments. See DAY_3_CONTINUATION_REPORT.md for current hosted test status.
