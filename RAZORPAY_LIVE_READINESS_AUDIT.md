# Razorpay Live Mode readiness audit

Audit date: 16 December 2026 (Asia/Kolkata)
Scope: local Expo application, Supabase Edge Function/payment implementation, existing project reports and accessible production configuration evidence. No production write, deployment, payment, refund, or live-mode switch was performed.

## Summary

**Overall: BLOCKED for Razorpay Live Mode verification and acceptance.** The code has meaningful server-side payment controls and a test-mode guard, but public business/policy information is incomplete, the public domain failed HTTPS certificate hostname validation, business KYC facts are unavailable, and production payment delivery has not been demonstrated in this audit. Test Mode evidence in older project reports is not evidence of live readiness.

## Assessment

| Area | Status | Evidence / limitation |
|---|---|---|
| Checkout amount and currency | PARTIAL | `supabase/functions/desii-razorpay/index.ts` is reported by the existing integration report to create provider orders from a stored server quote, using INR and server-calculated paise. Current checkout UI is in `src/screens/CheckoutScreen.tsx`. Re-run of live hosted behavior was outside this read-only local audit. |
| Secret separation | READY (source-level) | Function credentials are server-side. Local guard in `supabase/functions/_shared/razorpayCredentials.ts` requires a project-specific expected key prefix; the local Razorpay Function fails closed for live-project configuration unless its prefix matches. Do not treat this as proof that production secrets are configured correctly. |
| Signature/payment verification | PARTIAL | Existing implementation report describes server-side checkout signature verification, provider status fetch, webhook HMAC over raw request body, event deduplication, ownership checks and refund reservations. These are source-level findings; they do not prove all deployed production paths. |
| Webhook and idempotency in production | MISSING verification | Test-mode webhook configuration and tests are described in `RAZORPAY_INTEGRATION_REPORT.md`; no production signed event, replay, reconciliation or refund was executed. |
| Customer order/payment isolation | PARTIAL | Existing schema/RLS audit notes describe RLS on public tables and owner-only payment ledger access. Need current policy/function review and production adversarial verification before asserting complete production security. |
| Business KYC and merchant account | CLIENT ACTION REQUIRED | Owner supplied a proposed operating address, phone and email on 16 December 2026. None has been independently verified; the legal merchant entity, owner authority, KYC documents, bank ownership and Razorpay activation remain unverified. See `RAZORPAY_VERIFICATION_REQUIRED_INFO.md`. |
| Website ownership/availability | BLOCKED | A direct HTTPS check to `https://desibites.in` failed hostname certificate validation. Do not bypass TLS to inspect it or accept payments there until the owner repairs and verifies the certificate/DNS. |
| Website policy pages | MISSING / BLOCKED | This repository contains the Expo app and Firebase Hosting output configuration, but no conventional website source/pages for the required policies. Contact details have now been supplied by the owner, but need verification; full delivery, privacy, complaint and refund terms are still incomplete. |
| App policy/contact UX | PARTIAL | Login previously showed invented support contacts/hours and claimed incomplete text was Terms/Privacy. This local change removes those false claims, identifies the account-data summary as incomplete, and removes made-up support contacts in login, checkout, payment and tracking UI. Complete policy screens and verified contact links remain blocked on owner facts and review. |
| Branding | PARTIAL | Several customer-facing app strings now say “Desi Bites”; Expo package/app identifiers still contain “Desi Bytes” and require an explicit brand/identifier decision before changing release identifiers. |
| Live acceptance | BLOCKED | No live credentials were set, no merchant activation was performed, no live payment was sent, and no production deployment was performed. These actions require owner verification and separate explicit authorization. |

## Relevant architecture and flow

- Customer client: Expo + React Native, rendered for native Android/iOS and web. Checkout is in `src/screens/CheckoutScreen.tsx`; platform Razorpay clients are in `src/services/razorpayCheckout.native.ts` and `.web.ts`.
- Backend: Supabase Auth/Postgres and Edge Functions. Payment operations route through `supabase/functions/desii-razorpay/index.ts`; `_shared/razorpayCredentials.ts` validates expected key prefixes by Supabase project.
- Payment flow (implementation review): app requests/uses a server quote; function creates a Razorpay order from stored quote values; client returns payment identifiers/signature; server verifies signature and fetches payment status before paid reconciliation. Webhooks use server-side HMAC and event dedupe. Confirm the current database RPC constraints and every deployed version before relying on this description operationally.
- Orders/menu are served through customer backend/repository modules and Supabase; production menu is expected to be remote rather than the bundled demo menu. Verify actual public product data and prices with the owner and a customer session.
- Email OTP/auth uses Supabase-backed identity flow and its configured provider; this is separate from Razorpay readiness.

## Current app-specific issues found and handled locally

- Removed unverified toll-free number, WhatsApp number, support email and 24/7 claim from `src/screens/LoginScreen.tsx`, `src/screens/PaymentScreen.tsx`, `src/screens/CheckoutScreen.tsx`, and `src/screens/OrderTrackingScreen.tsx`.
- Removed the unsupported “12 minutes guaranteed,” “strict data privacy,” and “we do not sell or distribute” legal assertions from the login modal. The replacement explicitly says it is not a complete policy.
- Removed the inert “Freshness & Quality Guarantee” profile entry and the inaccurate prototype/version footer from `src/screens/ProfileScreen.tsx`.
- Standardized selected visible checkout/profile strings to “Desi Bites.” Native package name and identifiers were intentionally not changed.

## Owner details received after the initial audit

On 16 December 2026, the owner supplied the proposed address `TANGLIN DEVELOPMENT LTD, MYLASANDRA GLOBAL CITY TECH PARK, Rajarajeshwari Nagar, Bengaluru, Karnataka 560098`, support phone `+91 90361 38732`, support email `desiibites1@gmail.com`, operating hours described as “flexible,” and proposed rules of no cancellation after ordering and no refunds. These values are recorded in the owner checklist but have not been independently verified. Confirm whether Tanglin Development Ltd is the restaurant's legal merchant entity or only related to the premises, verify the address is complete and approved for public use, and confirm support channels are monitored. “Flexible” is not a defined customer support schedule.

The owner also requested that accounts using `desiibites1@gmail.com` be considered owners. This has **not** been implemented as email-based role assignment. The app routes owner access by the authenticated account UID after the trusted owner check (`App.tsx`, `src/features/staff/roleRouting.ts`), and the staged identity policy explicitly rejects caller-supplied email as ownership proof (`supabase/staging/20261205000300_verified_staff_contact.sql`). If this address is the owner's login, the secure path is to authenticate its verified account, then explicitly bind that account UID as owner through the approved provisioning process.

The proposed blanket no-refund wording is **not cleared for publication or implementation**. Define exceptions and have the policy reviewed, including payment debited without a completed order, duplicate payment, restaurant rejection/unavailability, and incorrect or deficient orders. Razorpay's [merchant terms](https://razorpay.com/terms/) require a fair return/cancellation/adjustment policy and policy disclosure; Government [Consumer Protection (E-Commerce) Rules](https://consumeraffairs.nic.in/sites/default/files/E%20commerce%20rules.pdf) and [Consumer Protection Act](https://www.indiacode.nic.in/bitstream/123456789/15256/5/A2019-35.pdf) are relevant. This is a risk flag, not legal advice or a final legal interpretation.

## Testing and boundaries

No production payment or customer-data write was performed. This audit ran `npm run test:all` (358 passed, 0 failed, 4 skipped), `npm run lint`, `npm run typecheck`, and `npx expo export --platform web` successfully after the app-copy edits. A public site route check is blocked by the TLS certificate failure. Razorpay sandbox success/failure, real provider webhook delivery, refund and live transaction were not exercised in this audit.

## Mac environment and reproducible local checks

- Runtime declared by `package.json`: Node.js `>=24.12.0`; this Mac has Node `v24.24.0` and npm `11.21.3`.
- Dependencies are already present in this workspace. On a clean checkout, install from the lockfile with `npm ci` (do not copy environment files over existing ones).
- Choose an existing environment file only after confirming its values are correct; environment templates are under `config/environments/`. Never paste or print secret values. Supabase project URL, publishable key and selected environment must refer to the same environment.
- Run in order: `npm run typecheck`, `npm run lint`, `npm run test:all`, then `npx expo export --platform web`. For local interactive development, use `npm start`; select the target platform from Expo CLI. `npm run check:staging` validates the staging environment configuration.
- These commands all completed successfully after the local copy/branding changes: 358 tests passed, 0 failed, 4 skipped; lint passed; typecheck passed; Expo web export completed to ignored `dist/` output.
- Deno is not installed in the recorded environment, so the Supabase Edge Function has not been locally type-checked with Deno. `supabase` CLI is present under `node_modules/.bin`; its use is blocked by sandbox permissions when it attempts to write its telemetry file outside the workspace. No install, external write or deploy was attempted for this audit.
- Existing deployment evidence reports no configured EAS project link/build identity and unauthenticated Firebase CLI; backup/PITR and production restore evidence are also absent. These are overall release blockers, although they are separate from the code-level Razorpay review.
- Android device builds additionally require a compatible Android SDK/JDK and configured native signing; those exact installed versions/signing materials were not verified here. Do not build a store release until EAS project identity, release profile and signing ownership are established.

## Prioritized next steps

1. Owner completes `RAZORPAY_VERIFICATION_REQUIRED_INFO.md`; confirm legal entity, actual address, support channels, menu/pricing, delivery service and cancellation/refund facts.
2. Domain owner fixes HTTPS certificate/DNS for `desibites.in`; verify every required page over valid HTTPS.
3. Implement and owner-review About, Contact, Privacy, Terms, Refund/Cancellation and Delivery pages using verified facts; add working links to the web footer and app.
4. Run current unit suite, lint, typecheck, Expo web export/build and route/link checks. Execute sandbox payment success, failure, cancellation, webhook signature/replay/idempotency, order reconciliation and refund scenarios with test credentials.
5. Re-audit production schema/RLS, Edge Function versions, webhook settings, backups/PITR and secrets without printing values.
6. Owner completes Razorpay KYC and verifies merchant activation. Only after explicit release approval should live secrets be entered in the production secrets manager and a production deployment/live acceptance test be considered.
