# Razorpay verification: owner supplied information required

This checklist tracks details supplied by the owner and facts still needing confirmation. Owner-supplied details below have not been independently verified. Do not treat them as published policy or KYC proof until checked against business records and approved by the owner.

## Supplied by owner (16 December 2026)

- **Proposed operating address:** `TANGLIN DEVELOPMENT LTD, MYLASANDRA GLOBAL CITY TECH PARK, Rajarajeshwari Nagar, Bengaluru, Karnataka 560098`.
- **Support phone:** `+91 90361 38732`.
- **Support email:** `desiibites1@gmail.com`.
- **Owner access request:** the owner requested that an account using `desiibites1@gmail.com` be treated as the shop owner. This request is recorded, but automatic owner access by email has **not** been enabled.
- **Operating hours:** “Flexible” (exact availability and time zone are not yet defined; do not advertise this as 24/7).
- **Proposed cancellation rule:** “No cancellation after ordering.”
- **Proposed refund rule:** “No refund will be issued.” This is recorded as the owner's proposed rule, not accepted as a complete or legally reviewed policy. See the unresolved refund cases below before publishing.

## Legal business and merchant identity

- Registered legal name and business type (individual/proprietorship/partnership/company/etc.). Confirm whether `TANGLIN DEVELOPMENT LTD` is the restaurant's legal merchant entity, the address/site operator, or part of the location only. **Needed for merchant KYC and consistency with the bank account.**
- Registered/business address and any applicable registration, tax, food-safety or other licence details/documents. **Needed for merchant verification and any required public disclosure.** Supply only documents that actually exist.
- Name of the authorized account representative and proof of authority, if Razorpay requests it.
- Confirm the Razorpay account belongs to this business and the settlement bank account is eligible and in the same verified ownership.
- If `desiibites1@gmail.com` is to be the owner's sign-in address, sign in/create that account through the existing verified authentication flow, then have its authenticated account UID explicitly provisioned as shop owner through the trusted owner-provisioning process. Do not grant owner access to every account that submits or claims this email.

## Public contact and website

- Restaurant's customer-facing legal/business name and trading name; confirm whether the public brand must be “Desi Bites” and whether the domain is `https://desibites.in`.
- Confirm the supplied operating address is a complete customer-facing postal/restaurant address, including building/unit and any directions needed; confirm whether customers can collect orders there. Confirm the business has permission to use this address.
- Verify the supplied support phone and email are active and monitored. Define actual support hours and time zone. Confirm whether WhatsApp support is monitored before presenting this number as WhatsApp support.
- Repair and confirm HTTPS for the domain. The current check to `https://desibites.in` failed hostname certificate validation; do not ask customers to bypass this browser warning.

## Food ordering and delivery facts

- Confirm the menu, item descriptions, photographs, INR prices, taxes, and availability are current and authorized for publication.
- Confirm actual restaurant operating hours (currently described only as “flexible”), areas served (including PIN codes), delivery or pickup options, delivery charges, minimum order, free-delivery conditions, and realistic estimated times.
- Explain order acceptance/rejection and what happens if the restaurant cannot fulfil an order.
- Explain delivery failure, customer unavailability, and incorrect-address handling.

## Cancellations, refunds and support

- Owner proposed no cancellation after ordering. Confirm the order-status point at which preparation begins and have the rule reviewed before publishing. Do not add a cancellation fee without legal review.
- Owner proposed no refunds. This must not be implemented as “no exceptions” until the owner defines how duplicate charges, a payment debited but order not completed, restaurant-rejected/unavailable orders, missing/wrong/defective food, and any other legally required remedy are handled. Razorpay's merchant terms require a fair return/cancellation/adjustment policy and disclosure; payment-provider or legal obligations may require refunds in some cases.
- State the complaint review process, evidence needed, who authorizes a remedy/refund, how accepted refunds are initiated, and the timeframe the restaurant can actually meet. Have the final language reviewed for applicable consumer/e-commerce law and the merchant's Razorpay terms.
- Confirm who initiates refunds and the support escalation route. Do not promise a processing deadline unless the owner has verified it against their payment and banking operations.
- Give the actual complaint contact and hours that should appear on the site/app and merchant account.

## Privacy and terms review

- Confirm the business privacy contact for access, correction, deletion and other customer data requests.
- Confirm the actual use of analytics, cookies, push notifications, delivery partners, and any other customer-data recipients beyond the services already visible in the implementation.
- Have the owner/legal adviser approve the final Privacy Policy, Terms and Conditions, Refund/Cancellation Policy and Delivery Policy before public publication. Technical implementation does not establish legal compliance.

## Live Razorpay configuration (owner/operator action)

- Complete Razorpay merchant KYC and activation in the business-owned Razorpay dashboard; provide any requested business documents directly to Razorpay.
- After verification, provision live Key ID, API secret, and a distinct webhook signing secret **directly into the production Supabase Edge Function secret store**. Never send these secrets in chat, commit them, or place them in Expo `EXPO_PUBLIC_*` variables.
- Confirm the production webhook URL, event list, signing secret, and successful signed delivery/replay using Razorpay's dashboard. Confirm payment reconciliation and refund workflow in a controlled process.
- Authorize any production deployment and the explicit switch to live credentials separately. Neither was performed as part of this audit.

## Still needed: response template

Provide the facts securely to the project owner/developer, not as credentials in this repository:

```text
Legal business name and type (confirm whether Tanglin Development Ltd is merchant entity):
Trading name (confirm Desi Bites):
Business/operating address (confirm full address and customer pickup):
Owner/authorized representative:
Support phone confirmation and monitored hours/time zone:
Support email confirmation and monitored hours/time zone:
WhatsApp support (yes/no, monitored hours):
Exact restaurant operating hours/time zone (currently described as flexible):
Pickup available (yes/no, address):
Delivery areas/PIN codes:
Delivery charge/minimum/free threshold:
Realistic delivery estimate:
Cancellation rules (proposed: no cancellation after order; define operational cut-off):
Refund exceptions, eligibility and process (proposed: no refunds; resolve required exceptions first):
Privacy requests contact:
Analytics/cookies and other data recipients:
Website/domain HTTPS repaired and verified (yes/no):
Menu/prices/images confirmed current (yes/no):
```
