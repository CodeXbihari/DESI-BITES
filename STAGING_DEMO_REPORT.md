# Staging demo authentication verification

**Scope:** temporary Supabase Auth email/password testing on staging project `wfjsjsmbesykvvbcsqft`. This did not implement MSG91, modify production, switch traffic, enable ordering, or create orders/payments.

## Accounts and identity

Six provider users were created with Supabase Auth Admin and each received a real password sign-in session through Supabase Auth. Four reused existing synthetic application UIDs; two received new synthetic UIDs. The private identity map ties provider UUIDs to those preselected application IDs. Roles are provided only by staging `shop_members`; account selection does not grant a role.

| Account | Application UID | Backend role | Result |
|---|---|---|---|
| Customer 1 | qa3-customer-a | customer | provider login, mapping, customer APIs pass |
| Customer 2 | qa3-customer-b | customer | provider login, mapping, customer APIs pass |
| Owner 1 | qa3-owner | owner of qa3-restaurant | team/count management and cross-shop denial pass |
| Owner 2 | qa3-owner-b | owner of desi-bites-staging | team/count management and cross-shop denial pass |
| Delivery 1 | qa3-agent | delivery at qa3-restaurant | assignment-scoped APIs pass |
| Delivery 2 | qa3-agent-b | delivery at desi-bites-staging | assignment-scoped APIs pass |

Credentials are in ignored `.env.staging.demo-accounts.json` with file mode 0600. Values are deliberately not included here or in committed documents. Passwords are random, provider-managed, never in frontend source. Accounts expire through the private staging allowlist after seven days. Six demo application records are counted in addition to one pre-existing staging Auth user.

## Genuine hosted request results

`docs/staging-demo-hosted-results.json`: **49 checks passed, 0 failed**. Each of the six sessions verified Auth subject and server identity mapping, own profile, cross-account read denial, direct role-write denial, private allowlist access denial, menu table read and empty order scope, and refresh. Role-specific tests verified owner team and order counts, other-shop denial, owner grant of delivery membership using the trusted Auth email without Firebase phone data, agent membership/destination reads, and rejection of agent team reads. Customer tests created/read/deleted a synthetic address and denied cross-account insert. Also passed invalid password, anonymous provisioning denial, invalid bearer 401, production REST rejection of a staging JWT with HTTP 401, staging identity expiry denial/restoration, and refresh-token invalidation after logout for each account.

Elapsed JWT expiry was not simulated; allowlist expiry is an application authorization check that was tested. No cross-project identity was created in production. The only production request was a read-only authorization probe; no write was made. Database ledger/count evidence is in `docs/staging-demo-database-checks.json`: seven Auth users total, six active demo identities, seven application accounts, 41/41 application tables with RLS enabled, 8 menu records, 0 orders, temporary migration recorded.

## Device and feature evidence

A fresh Stage 1 development APK built from the isolated source snapshot and installed on emulator and physical phone. The emulator initially had a two-day clock error; setting its clock to host time fixed environment mismatch. On the prior installed staging APK, Customer 1 signed in on the emulator, UI displayed `qa3-customer-a`, and customer home opened. The final package metadata correction then rebuilt successfully and installed on the emulator; reopening the final APK was attempted but the device launch command timed out. Therefore the protected-screen result is verified on the immediately preceding demo build, while final-build protected acceptance remains unverified. The home showed “Delivery is currently unavailable. Pickup remains available.” This is consistent with preserved staging flags. Menu item rows were not visibly confirmed. Android owner and delivery screen login have not been completed on device.

The physical phone displays an AVG “Suspicious app found” warning for the staging package. This was not bypassed or dismissed. No protected physical-device test is claimed until the user reviews the warning.

## Build isolation and test results

Demo web export and non-demo web export both succeeded. Bundle inspection found the account strings/banner/password UI only in demo export. Production-target configuration with demo enabled was rejected. Android Stage 1 build succeeded, SHA256 recorded in `docs/staging-demo-build-manifest.json`; use that manifest for the exact source snapshot hash and artifact hash. This is a development client, not a production-signed APK.

Automated root suite: **291 passed, 0 failed, 3 skipped (294 tests)**. Functions suite: **116 passed, 0 failed**. Combined: 407 passing, zero failing, three existing skips. The skips are the documented opt-in remote production import snapshot tests. ESLint and app/Functions TypeScript checks passed. The demo added five regression tests for policy, Metro exclusion, production launcher rejection, temporary SQL restrictions and identity-bound tenant selection; test count rise is retained.

## Remaining gates

Protected customer profile/address UI and home render on emulator. Device menu data, checkout, paid order, owner screen, delivery screen, navigation, realtime, physical acceptance, notification receipt and payment remain untested. Staging `accepts_orders` and `delivery_enabled` remain false. No test order or payment data was generated. Supabase Auth custom JWT expiry timing was not awaited; refresh and logout/reuse were checked using actual sessions.

Day 4 can use server API evidence for protected API permission tests. Day 5 payment and notification work remains necessary. Day 6 must replace this password provider with the approved MSG91 Email OTP migration, retain trusted identity/RLS checks, then disable and remove demo credentials and code per `STAGING_DEMO_AUTH.md`. Production remains NO-GO.

## December 5 continuation

The expanded hosted run used genuine sessions for the existing six staging demo roles. It recorded 53 passes, including direct order-write denial for all six roles. The allowlist-expiry and production-token probes could not be refreshed because the local Supabase CLI had no access token. The 9044eec baseline report still records the earlier 49-check run and its HTTP 401 production rejection. A later retry stopped before checks after provider sign-in failed; no cause is established.

Stage 1 Android debug build succeeded. Owner/delivery screens were not accepted on emulator when an Android security warning appeared; it was not bypassed. Physical protected-device acceptance remains unverified.

Synthetic qa3-restaurant is enabled for staging quote testing at 3 km / ₹200 / ₹0. The separate desi-bites-staging shop remains disabled. Hosted quote tests passed 6/6 with no order, payment or notification. Production is unchanged and NO-GO. See DAY_3_CONTINUATION_REPORT.md.

## December 6 final device/API update

The approved Stage 1 physical build loaded the current staging Metro bundle and the existing synthetic owner session rendered the owner dashboard with the server-verified role. During this final test an unexpected Truecaller missed-call overlay covered the screen; I stopped before switching roles. The emulator was in Expo Go, not Stage 1. Delivery login/dashboard/logout therefore remain unverified on Android. No Android security warning was bypassed, no order/payment was created, and production was not touched. Temporary USB Metro mappings created for the test were removed; the pre-existing 8091 mapping was preserved.

The owner payment-ledger request was reproduced with a genuine synthetic owner session and returned HTTP 404 because `desii-razorpay` is not deployed in staging. Payment, reconciliation and refund acceptance remain blocked until Day 5 setup. Client error mapping now produces a clear service-not-deployed message instead of the generic Supabase Functions error; the message was not reverified on-device. No database mutation occurred.

Natural expiry of a provider-issued staging token is verified at +120.249 seconds: the original JWT received PostgREST 401 and returned no profile rows; Auth returned 403. Explicit refresh afterward issued a usable session. The earlier +30.208-second own-profile read returned HTTP 200; the exact clock-skew tolerance is not documented. See `RLS_VERIFICATION_REPORT.md` for exact timestamps and timing evidence.


## Day 4 native acceptance update — December 6, 2026 (IST)

The authorized physical phone and emulator both had `com.desi.app.stage1` foregrounded. Physical Stage 1 signed into the existing synthetic Customer 1 and rendered customer Profile/Home; the Home accessibility tree and screenshot show actual fetched synthetic menu rows and prices. Owner and Delivery Agent 2 protected dashboards were already verified on the Stage 1 emulator with server-verified role banners. The Stage 1 build type builds as `:app:assembleStage1`; resulting APK is a debug development artifact, not release-signed. Hosted quote checks 6/6 passed; no order or payment occurred. Physical sign-out was not confirmed in this run. Full interaction/ordering remains open.

## Day 4 cart persistence follow-up — December 7, 2026

Cart persistence now uses per-account local storage with ownership/version validation and unit coverage. The Stage 1 Android bundle launched but could not advance past the splash screen because the emulator failed DNS resolution for the staging Supabase hostname. Therefore no add/quantity/remove/relaunch acceptance is recorded. Existing hosted demo/RLS evidence was not rerun or invalidated; no accounts or database rows were changed.

## Device/network update — 7 December 2026 (IST)

Stage 1 application-level access recovered after a non-wiping emulator cold restart: the existing synthetic owner session reached a “Server verified” owner dashboard, and customer UI rendered synthetic menu data. This is not a customer-role sign-in proof. Native cart add, quantity update and removal were observed. Process restart led to an Android chooser between two Desi Bites apps; interaction stopped, so persisted cart restoration is not confirmed. No order or backend mutation was created. Existing six-account hosted checks remain prior evidence and were not rerun here.

## Day 5 staging read-only checks — 7 December 2026

Auth health returned 200; current staging function inventory contains only widget-auth v9 and send-sms v5. Read-only notification query confirms no Cron, pg_net, dispatch secret, device token, queue or sent delivery. No hosted account/order changes were made. The emulator cart interaction worked; restart chooser remains unresolved.

## Day 5 authenticated customer recheck — 7 December 2026

Using the local owner-only fixture for Customer 1, a genuine Supabase Auth session passed provider user lookup, `desii_provision_identity`, own-profile access, cross-account profile isolation, no staff membership, and denial of the owner-only delivery-team RPC. The authenticated payment function verified the token and returned 404 for a deliberately nonexistent quote; no Razorpay API request, quote, payment, or order was created. The customer test session was signed out locally and no token/password was logged. On Android, Stage 1 opened to the pre-existing synthetic OWNER dashboard; it was not used as customer evidence. Customer protected UI login/navigation remains unverified on device.

## Updated device authentication diagnostic — 9 December 2026

The latest Stage1Standalone package was installed in place on the authorized physical Android target. ADB reported success; installation did not clear app data. The staging login picker appeared. The embedded public project URL and publishable key match `.env.staging` (only boolean match results were inspected). A device-browser request to the Auth health path showed a secure connection and the expected no-API-key response for an anonymous diagnostic request. This establishes device DNS/TLS/HTTP reachability, not successful login. No password was changed and no current-build sign-in result has been received.
