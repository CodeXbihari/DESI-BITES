# Day 3 Final Verification — December 6, 2026

Repository branch: `repair/supabase-verification-dec15`
Starting checkpoint: `b87cbf1`
Scope: final Day 3 verification only. No production deployment or mutation, COD migration operation, real order, payment, or user notification occurred.

## JWT expiration

The confirmatory test used a genuine staging Auth session, disabled automatic token refresh, and retained the original signed JWT through both expired-token checks. Signed `exp`: **2026-12-05T21:19:12.000Z**.

| Request | Actual UTC time | Time after `exp` | Result |
|---|---|---:|---|
| Valid own-profile read before expiry | 2026-12-05T21:19:12.995Z | Before expiry | PostgREST 200; own profile visible |
| Expired original JWT to PostgREST | 2026-12-05T21:21:12.249Z | +120.249 s | HTTP 401; no protected profile row returned |
| Same expired JWT to Supabase Auth `getUser` | 2026-12-05T21:21:13.383Z | +121.383 s | HTTP 403 |
| Auth token-endpoint responses after the expired-token checks | 2026-12-05T21:21:13.626Z and 21:21:14.140Z | — | HTTP 200; the script’s explicit refresh succeeded |
| Own-profile request using refreshed session | 2026-12-05T21:21:14.324Z | — | PostgREST 200; own profile visible |

In the earlier probe, the original token returned one own-profile row at `2026-12-05T20:17:51.208Z`, **+30.208 seconds** after its signed expiry of `20:17:21.000Z`; Supabase Auth rejected it at `20:17:51.731Z` with HTTP 403. Supabase says server clocks can differ by tens of seconds, but does not publish an exact verifier grace. The short-window behavior is not conclusively attributed to clock skew. The +120-second probe did not return protected data.

Staging API gateway `response.origin_time`: 963 ms for the PostgREST 401, 212 ms for Auth 403, 516 ms for refreshed PostgREST 200. A response `Date` header and proxy timing were not recorded, so exact clock offset cannot be computed. No JWT or request body was logged. See [Supabase session guidance](https://supabase.com/docs/guides/auth/sessions).

## Android delivery-agent acceptance

The physical Stage 1 app loaded the current staging bundle and the synthetic owner dashboard rendered with server-verified membership. A Truecaller missed-call overlay then covered the screen; device interaction stopped without switching roles or dismissing the overlay. The emulator was in Expo Go rather than Stage 1, so it was not used. Delivery-agent login, protected dashboard, mapping, and logout remain **untested**. No security warning was bypassed. Temporary USB reverse mappings 8081 and 8082 were removed; pre-existing 8091 remains.

## Owner Edge Function error

Staging Edge invocation logs recorded `/functions/v1/desii-razorpay` at **HTTP 404**, 26 ms, `2026-12-05T20:26:13.335Z`. Staging has only `desii-send-sms` v5 and `desii-widget-auth` v9; no Razorpay function is deployed. A genuine synthetic owner session reproduced the read-only `ownerPaymentLedger` request at `2026-12-06T09:43:42.154Z`, HTTP 404. No database mutation occurred.

The endpoint is used for owner payment history, reconciliation, and refunds. Those features are unavailable in staging until the Day 5 payment setup. Menu and ordinary order reads use authenticated PostgREST and are separate. `src/backend/supabase/roleTransport.ts` now turns a missing-function 404 into an explicit service-not-deployed error while preserving other failures. Regression tests cover 404, non-404 errors, and successful results. The updated message was not reverified on-device.

## Dependencies, backups, and deployment provenance

- Fresh `npm audit`: **16 moderate, 0 high, 0 critical, 0 low**. Most findings are transitive tooling paths; Expo/fingerprint shipped-bundle reachability is unproven. No force update was applied.
- `supabase backups list`: zero physical backups for both staging and production. PITR is disabled on both; no restore was attempted. `ROLLBACK_GUIDE.md` now documents an isolated restore rehearsal procedure. Supabase’s [backup guide](https://supabase.com/docs/guides/platform/backups) recommends restoring to a new project when preserving the source is important.
- Current staging migrations: 22; production: 19. Staging functions: SMS v5 and widget-auth v9. Production functions: notification dispatcher v7, Firebase auth v8, Razorpay v7. Platform function build digests are available, but no matching Git SHAs are provided; historical deployed source revisions remain unknown.
- COD version `20261202000500` remains unapplied; no COD migration content was inspected, edited, or executed.

## Verification results

- App/backend tests: **302 passed, 0 failed, 3 skipped** (305 total). Skips remain the documented opt-in production import-snapshot checks.
- Functions tests: **116 passed, 0 failed**.
- ESLint, app TypeScript, Functions TypeScript, staging configuration guard, staging web export, Stage 1 Android Gradle build, and `git diff --check`: passed.
- Existing hosted evidence remains 55/55 staging role/RLS checks and 6/6 quote checks. This follow-up created zero orders and attempted zero payments.

## Verdicts and blockers

1. **Day 3: CONDITIONAL PASS.**
2. **Day 4 eligibility: NOT ELIGIBLE.** Delivery-device acceptance and review of the unquantified +30-second window remain open.
3. **Production: NO-GO.** Open blockers include device acceptance, moderate advisory disposition, recovery-point availability and isolated restore evidence, unknown deployed Git provenance, and staging payment/notification setup.

The requested project documents were updated in the working tree. This narrow checkpoint intentionally avoids staging the other pre-existing workspace edits.
