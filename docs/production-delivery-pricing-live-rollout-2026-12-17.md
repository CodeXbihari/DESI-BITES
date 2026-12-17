# Production delivery pricing rollout — 17 December 2026

## Change

- Production project: `cxqulxxpaorglpwowaoq`.
- Applied `supabase/migrations/20261217000100_desii_distance_delivery_pricing.sql` to production with the Supabase SQL query command. Recorded only migration version `20261217000100`; the separate COD migration remains unapplied.
- Delivery is priced at ₹7 per kilometre, pro-rated to the nearest paisa, using straight-line distance from the configured shop coordinates to the customer-confirmed drop-off location. Pickup remains free.
- Production read-only checks before application confirmed delivery was enabled and shop coordinates were configured.

## Post-deployment evidence

- Production migration list reports `20261217000100` applied. `20261202000500` (COD) remains absent from the remote migration ledger.
- Read-only database checks confirmed the quote function contains the ₹7/km formula, customers can execute the delivery quote RPC, anonymous users cannot, and the legacy delivery quote RPC requires a drop-off location.
- No real customer order or payment was created during verification.

## Android APK

- EAS build: `5c1964b3-1b6a-47d1-9756-13aa6a5a3c88`, profile `production-apk`, internal distribution, package `com.desi.app`, version `1.0.0`, version code `1`.
- Build source commit: `15159bbac634f3f588b71188396dc101086cb405`.
- APK SHA-256: `6b3185395105ef8d5c0053d55725d41978d4679dfb56d115e64f320cfd72fe4f`.
- Signing certificate SHA-256: `04fa94a5bcfc13487e7ed4393eae2f1c08c4a8ae8c76bbba728e858ea1544882`; it matches the previously verified production AAB certificate.
- APK path on the build machine: `/private/tmp/desi-bites-production-2026-12-17.apk`.
- This APK is internally distributed and has not been submitted to Google Play.

## Rollout limitation

Older app builds that call `desii_create_quote` without drop-off coordinates will now be rejected for delivery quotes. Customers need the updated APK (or a later Play release) to place delivery orders. The production price calculation is server-side; the app displays the server quote before payment.
