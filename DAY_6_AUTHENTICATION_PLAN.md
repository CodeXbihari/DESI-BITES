# DESI-BITES — Day 6 authentication plan (planning only)

**No authentication code, provider configuration, login UI, or database auth migration was changed on Day 5.** Day 6 implementation is not started here.

## Existing architecture to preserve during design

- Core app policies and existing user records use the established application UID/role relationships; staging currently has a temporary Supabase Auth demo identity bridge.
- Legacy `desii_private.firebase_uid()` naming and identity mapping remains in the shared migration chain. Production authentication is not proven migrated to Supabase Auth.
- Owner, customer and delivery permissions must continue to derive from trusted server-side identity mapping and memberships, not a client role field.
- MSG91 is an external verification/delivery provider; a successful MSG91 response does **not** itself prove a Supabase session exists.

## Planned flow to prove before implementation

1. Customer submits a normalized email; server validates input, applies per-IP and per-account send limits, and returns a generic response to reduce account enumeration.
2. Server creates a short-lived one-use OTP challenge, stores only a keyed digest, and sends the code using the approved MSG91 transactional email mechanism.
3. User submits the code; server checks challenge binding, expiry, attempts, resend cooldown, one-time consumption and replay rejection.
4. After verification, backend finds or provisions exactly one Supabase Auth identity linked to the existing application UID. Never merge an account using an unverified email and never let the client assign roles.
5. Establish a genuine Supabase Auth session using a currently documented, supported provider/session-issuance flow. Do not forge JWTs, return a service-role key, expose MSG91 credentials or assume external OTP verification automatically creates a Supabase session.
6. Verify token refresh, expiry, logout, account switching and RLS with separate customer/owner/delivery sessions before removing any legacy bridge.

## MSG91 prerequisites

- The account must have Email service enabled and the sending domain/subdomain verified.
- MSG91's current setup instructions require DNS records supplied in the console (SPF/DKIM TXT, MX and CNAME/return-path); exact host/value must be copied from that account's domain settings, never guessed.
- Create and approve the transactional email template and sender identity; configure the API integration. Keep `MSG91_AUTH_KEY`, domain/template identifiers, and digest-signing material exclusively in Supabase server secrets.
- Test deliverability using a controlled address and inspect provider logs; accepted API call is not delivery evidence.
- MSG91 docs distinguish OTP APIs/widgets from the Email Send API; confirm which currently supported product offers email OTP semantics and template variables before coding. Email Send API uses a server authkey and template. [MSG91 Email setup](https://msg91.com/help/transactional-email/step-by-step-process-to-configure-email-api-in-msg91) · [MSG91 Email API](https://docs.msg91.com/en/email/send-email/send-email) · [MSG91 OTP overview](https://docs.msg91.com/OVERVIEW)

## Day 6 acceptance gates

- Account/role mapping reviewed; no duplicate identities or self-role assignment.
- Supabase session issuance method confirmed from official current Supabase Auth docs.
- Staging-only OTP request/valid/invalid/expired/resend/replay/rate-limit tests.
- Genuine session refresh/logout and customer/owner/delivery RLS isolation tests.
- Existing customer order history, restaurant ownership and delivery membership preserved.
- Production auth remains untouched until a separately reviewed migration plan and explicit production approval.
