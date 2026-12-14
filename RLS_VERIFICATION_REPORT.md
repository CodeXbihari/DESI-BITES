# Day 3 RLS and identity verification

Production remains NO-GO. RLS was never disabled. Evidence: docs/day3-hosted-rls.json, docs/day3-hosted-comparison.json, tests/day3Database.test.mjs. All writes in the hosted role test rolled back; synthetic seed data is the only persistent fixture data.

| Environment/test | Allowed / denied evidence | Limits |
|---|---|---|
| Hosted staging authenticated database role | Own transient address visible; another customer's addresses hidden | Trusted SQL connection set claims for an already confirmed mapped identity; not a genuine JWT API session |
| Hosted staging owner database role | Team read in synthetic authorized shop succeeds | Temporary membership rolled back; not a permanent role grant |
| Hosted staging negative cases | Unauthorized staff mutation, self-role insert and cross-shop team access denied | Tests SQL policy/RPC enforcement, not token issuance/signature verification |
| Hosted anonymous REST | customer_addresses returned HTTP 401 | Genuine network request; no private rows printed |
| Local PostgreSQL staged schema | Owner grants confirmed mapped email agent without Firebase phone record | Local controlled fixture only; no email account was confirmed/fabricated in hosted Auth |
| Local negative cases | Unconfirmed mapped email denied; customer cannot grant roles; agent cannot read owner team; cross-shop owner denied | Synthetic role/claims tests, no MSG91 messages |
| Storage | Both projects have zero buckets; storage policy metadata inspected | No uploaded object/storage user workflow to exercise |

All 40 staging and 38 production application tables checked have RLS enabled. Policy names, commands and expression hashes are recorded in metadata evidence. Presence/enabled flags alone do not establish policy correctness.

## Identity preservation and scoped repair

Existing application UIDs remain unchanged. The staff-contact migration adds a private email contact column and accepts either a legacy verified-phone record or an existing trusted auth_identity_map joined to a confirmed, non-anonymous, non-banned Supabase Auth email user. Caller-supplied email and user metadata are not trusted. Owner membership authorization and revoke/location cleanup remain intact; no existing map/profile/order is rewritten or merged.

The existing session identity helper still requires the current phone-verified Supabase subject. It was deliberately not changed. Email-only login/session readiness therefore remains Day 6 even though staff grant SQL is prepared for securely mapped email identities. Local tests cover this grant path; hosted email-only role/session testing is incomplete.

## Remaining gaps

No genuine customer/owner/agent authenticated REST sessions were issued or tested. Assigned-order visibility, cross-order denial, allowed/denied location sharing, payment APIs, actual menu UI and full token expiry/revocation require valid controlled sessions. Orders were not fabricated or paid. Day 4 tests can use existing authorized sessions if available; otherwise remain blocked until Day 6. Do not call the database-role evidence an end-to-end login or JWT test.


## Day 3 final verification — December 5, 2026 (authoritative update)

Evidence refreshed in docs/day3-hosted-rls.json and docs/day3-final-staging-checks.json. Anonymous private REST request: HTTP 401. Transaction-scoped SQL claims tests passed own address, cross-customer denial, cross-shop denial, owner team access, self-role denial and staff-write denial. All test fixture writes rolled back. These tests use trusted database execution, not genuine client JWTs.

Staging 40/40 application tables have RLS enabled; production 38/38. Staging has 14 cataloged public policies; private tables are protected behind trusted functions and have RLS enabled. Zero storage buckets were observed, so no real object upload/download acceptance was possible. Menu/membership orphan aggregates are zero. No RLS disable or policy relaxation occurred.

**Unverified:** authenticated customer own-record and denied cross-account API access; actual owner management; actual delivery access/revocation; invalid JWT, role escalation, storage objects, token expiry and identity lifecycle. The user confirms no signed-in staging roles. One staging Auth user has a confirmed phone and no confirmed email; current client email work must not be reported as verified against it. Do not manufacture sessions, verified contacts or role tokens. Day 6 identity work is a dependency.

## Day 3 continuation — real staging demo sessions

Six provider-issued staging demo roles were used. Direct inserts into orders were rejected by hosted RLS for both customers, both owners and both delivery agents. The expanded run recorded 53 passed checks; two additional probes need a signed-in Supabase CLI session. The checkpoint 9044eec report records the earlier 49-check run, including production HTTP 401 for a staging JWT. No order row or production write occurred and RLS was not relaxed.

Latest counts: 41 staging / 38 production application tables, with 14/14 public tables RLS-enabled on both projects. Natural JWT expiry and owner/delivery emulator screens remain unverified. See DAY_3_CONTINUATION_REPORT.md.

## Natural JWT expiry evidence — December 6, 2026

The confirmatory staging run used a genuine customer session with `autoRefreshToken: false`; the protected PostgREST and Auth requests used the original signed access token. Signed expiry: **2026-12-05T21:19:12.000Z**. The valid pre-expiry own-profile read at **21:19:12.995Z** returned HTTP 200 and one own profile.

| Request | UTC timestamp | Elapsed after signed exp | Result |
|---|---:|---:|---|
| PostgREST own-profile request with original token | 2026-12-05T21:21:12.249Z | +120.249 s | HTTP 401; response body not read as rows; protected row not returned |
| Supabase Auth `getUser(original token)` | 2026-12-05T21:21:13.383Z | +121.383 s | HTTP 403 |
| Auth token-endpoint responses after both expired-token probes | 2026-12-05T21:21:13.626Z and 21:21:14.140Z | — | HTTP 200; the script’s explicit refresh succeeded |
| PostgREST own-profile with refreshed session | 2026-12-05T21:21:14.324Z | — | HTTP 200; only the user’s own profile was visible |

The earlier natural run had signed expiry **2026-12-05T20:17:21.000Z**. PostgREST returned HTTP 200 with the single own-profile row at **20:17:51.208Z** (+30.208 s); Auth rejected the original token with HTTP 403 at **20:17:51.731Z** (+30.731 s). This is not a cross-account exposure. Supabase’s session guidance says server clocks can differ by tens of seconds, but publishes no exact expiration leeway. At +120.249 seconds access was denied, so no prolonged post-expiry authorization was observed; the precise +30-second window remains unquantified.

Available server-side timing from staging API gateway logs: PostgREST 401 `response.origin_time=963 ms`; Auth 403 `212 ms`; refreshed PostgREST 200 `516 ms`. Gateway log `Date` and proxy-latency values were empty for these events, so clock offset cannot be measured from the available record. No JWT, credentials or request body were logged.

Delivery-agent UI remains unverified on device. The owner dashboard was previously accepted, but the physical phone displayed an unexpected Truecaller overlay during this final attempt, and the emulator foreground was Expo Go. Device interaction stopped without role switching.


## Day 4 continuation — December 6, 2026 (IST)

The existing `docs/staging-demo-hosted-results.json` records 55 passed and 0 failed hosted staging role/RLS checks for six synthetic accounts. The report includes genuine provider sessions, identity mapping, own/cross-account profile visibility, privilege-write denial, role-scoped reads, and direct order-insert denial. The six quote checks were separately run this continuation and passed; quotes made no orders. No RLS policy was disabled or changed. The 55-check suite was not rerun because its script creates/deletes staging address/identity fixtures and probes production rejection, outside this continuation's no-write/no-production-traffic scope. See `DAY_4_IMPLEMENTATION_REPORT.md`.

## Day 4 continuation — December 7, 2026

The existing 55/55 hosted role/RLS check artifact remains the latest evidence and was not rerun. No new hosted authenticated read/write was performed because staging CLI inventory and Android hostname resolution failed. RLS was not disabled or changed. Current role/RLS isolation remains previously verified, not freshly reverified in this continuation. The current device session yielded no Supabase response, so it adds no new RLS evidence.

## Verification update — 7 December 2026 (IST)

No fresh hosted role/RLS mutation tests were run during this continuation. Previously recorded hosted role/RLS results remain historical evidence and are not represented as rerun. Current staging function inventory and endpoint access were read-only. No order, payment, membership, database fixture, or production record was written. Existing staging guard reports the exact staging Supabase URL, configuration valid, authentication verified false, production release approval false. Continue to require actual authenticated staging sessions for new customer/owner/delivery workflow claims.

## Day 5 scope — 7 December 2026

This continuation made no fresh authenticated role/RLS mutation checks. Prior hosted counts remain historical evidence only. Read-only staging health and notification readiness were queried; no records were written. Payment/order authorization cannot be exercised end-to-end until the staging payment function and approved synthetic checkout flow exist. No policy was loosened.
