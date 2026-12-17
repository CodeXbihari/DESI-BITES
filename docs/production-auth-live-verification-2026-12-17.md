# Production authentication and owner access verification — 17 December 2026

## Scope and environment

- Target: production Supabase project `cxqulxxpaorglpwowaoq`, shop `desi-bites-cafe`.
- No OTP code, access token, publishable key, signing key, or other credential is recorded here.
- The production Android package is `com.desi.app`.

## Authentication evidence

| Check | Result | Evidence |
| --- | --- | --- |
| Production OTP request | Accepted | A single `signInWithOtp` request using the production URL and publishable key returned no error for the owner email. This verifies request acceptance, not inbox delivery. |
| Inbox and OTP verification | Pass, user observed | User entered the code privately in the production app and reported a successful sign-in. |
| Initial protected route | Owner access failed | The production app opened the customer screen. |
| Auth identity and owner mapping, before fix | Mismatch confirmed | Read-only production aggregate query found one confirmed Auth account for the address, one active owner membership for the shop, and zero active owner memberships mapped to that Auth account. |

## Production correction

- Applied `supabase/operations/production_allowlisted_owner_email.sql` to the production project using `supabase db query --remote=cxqulxxpaorglpwowaoq --file ... --yes`.
- The operation replaces `public.desii_provision_identity()` so a confirmed, non-anonymous session whose provider-verified email exactly matches `desiibites1@gmail.com` receives an active `owner` membership for `desi-bites-cafe`. The app cannot supply the email used for this decision or a role claim. Existing server-side owner checks remain in force.
- The SQL command completed successfully. A subsequent read-only query confirmed that the exact-email rule is present in the production function.
- A second read-only query immediately after deployment found zero owner memberships because the active session predated the change.
- The user reopened the production app. A later read-only query found one active owner membership mapped to the confirmed Auth account.
- The user reports that after reopening, the app still opens the customer page. The user tapped “Shop administration” and reports that nothing happened.
- The previously installed binary opened the customer screen and its admin tap did nothing. This was reproduced as an outdated app issue: it did not include the local automatic owner-routing correction.
- A production-configured Android QA APK was built from the release candidate source and installed over the current app. Its debug certificate SHA-256 matched the certificate of the installed app, so Android retained the existing app data and signed-in session.
- After launch, the phone opened the OWNER dashboard directly. The screen displayed “Server verified” and populated the protected shop dashboard (counts, menu/catalog and recent-order sections). The owner experience calls the backend `admin({ op: 'access' })` and bootstrap operations; the role transport checks active membership server-side before returning shop details, menu, categories, and order counts.
- QA APK SHA-256: `f934cab6798ff579494adac1edfcda03a0956a72a66a6cccf7aeddc5c24f8d3b`. Device screenshot evidence was inspected locally and is not committed because it contains live shop data.

## App release and flags

- The production routing fix in `App.tsx` is local source only and is not in the installed production app yet.
- EAS project linkage was confirmed. With user approval, a new Android production keystore was created and stored in EAS for `com.desi.app`; private key material was not downloaded or recorded.
- EAS build `f7fc2cea-c11e-41b0-b7bb-07cf858b796a` finished for package `com.desi.app`, production profile, App Bundle version `1.0.0` / build `1`. The signed AAB is `/private/tmp/desi-bites-production-owner-candidate.aab`, SHA-256 `a9df55411b01e477666cb158d912f7ecb7498d592d78f098a17a20bcd66304ac` (67,139,843 bytes).
- The AAB archive verified; `jarsigner` verified its signature. The artifact SHA-1 and SHA-256 signer fingerprints match the EAS production keystore. Google Play upload-key compatibility is still unknown.
- The AAB has not been submitted or published. EAS reported `expo-updates` is not installed, so there is no OTA channel for delivering this code to existing installs; a store release or another supported installation path is required.
- Real production OTP sign-in, server identity provisioning, owner workspace routing, and protected owner dashboard reads are verified on the production-configured QA APK. `authenticationVerified` is now recorded as **true** in the verification manifest based on those observed results. The environment checker still prints `authenticationVerified: false` because `scripts/with-environment.mjs --check` is a static configuration check and does not perform or store runtime authentication verification; its output was not altered.
- A clean candidate manifest is at `/private/tmp/desi-bites-production-release-manifest.json`, for source commit `a5d43b155cef640a3e8aee4848e2944ad1b8df42` and the AAB hash above. `productionReleaseApproved` remains false until the exact artifact and deployment operations are explicitly approved and remaining release gates are resolved.

## Remaining verification

1. Verify the EAS AAB signing certificate against the Play Console upload key/app-signing setup before submission. The phone QA APK uses the existing debug key and does not validate the EAS production certificate.
2. Confirm Play Console recognizes the AAB as an upload for the existing `com.desi.app` listing. No Play submission has been made.
3. Review the exact AAB manifest at `docs/releases/production-owner-access-2026-12-17.json` and rollback plan, and authorize submission/promotion of that exact artifact.
4. Complete the other production checklist gates before claiming overall production readiness. `productionPromotionApproved` remains false; no production store release was submitted or published.
