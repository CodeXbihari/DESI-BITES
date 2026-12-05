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
