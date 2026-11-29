# Production readiness audit (historical)

> This audit predates the production implementation pass. Its statements about
> production Functions, ordering, delivery, and payment are no longer the current
> code status. See [production-completion-checklist.md](./production-completion-checklist.md)
> for the current implementation and owner setup requirements. This historical
> audit is retained as a record of the prior baseline.

Audit scope: current application code and checked-in Firebase configuration as
of 2026-11-24. No Firebase Console resources or production data were changed.

## Current readiness

The customer application has a Firebase Auth adapter for phone sign-in and uses
the Firebase Web/native SDKs. Web configuration comes from ignored `.env`
values; Android/iOS configuration files are ignored. These are client Firebase
identifiers/configuration, not Admin credentials. The checked-in Stage 1 Android
Firebase file is explicitly synthetic. No service-account file or Admin private
key is tracked. Production phone sign-in still requires Firebase Console provider
configuration, authorized web domains, and the correct Android signing
certificate fingerprints; these were not verifiable offline.

`firestore.rules` is labeled an emulator candidate and is not deployed. It
allows customers to read their own orders and active owners to read shop orders;
direct client order, status-history, and membership writes are denied. Delivery
staff have no direct Firestore order access. A signed-in user can read a complete
shop document, including `contactEmail`; if that field is private, move it into a
separately owner-readable document before production.

The Admin SDK Functions (`createCustomerQuote`, `confirmCustomerOrder`,
`getCustomerOrder`, `adminManage`, and `staffManage`) all call the exact
`requireQuoteEmulators` guard before Admin access. The guard requires the demo
project, emulator mode, and loopback Auth/Firestore endpoints. These are
emulator-only functions and deliberately fail closed in production. Do not
remove this guard as a deployment shortcut.

Within the emulator backend, callable Auth supplies the UID, owner and delivery
membership is re-read server-side, shop-owner mutations use transactions and
version checks, assignment requires an active delivery member and ready delivery
order, and delivery status follows the ordered handoff states. Customer order
lookup is UID-scoped. Firestore index definitions cover current order and
assignment queries, but they have not been deployed or verified against a
production project.

Order quotes and confirmations use server-side menu/address snapshots,
single-use submission receipts, and fixed unpaid status. Pricing is explicitly a
test-only demo policy. No payment provider, server-side payment intent, webhook,
refund/settlement handling, or payment reconciliation is implemented. The old
payment preview previously claimed success without a transaction; it now states
that payment is unavailable and leaves the order unpaid.

Delivery availability is stored on the shop record, can be changed only by the
server-verified owner, is shown on customer checkout, and is checked again when
the server issues or reconfirms a delivery quote. Pickup remains available and
existing delivery orders are unaffected. Location callables are also guarded by
the emulator-only environment check. They restrict sharing to the customer's
own active pickup order or a delivery partner's current assignment, require
explicit consent, expire after 90 seconds without refresh, and mark readings
stale after 45 seconds. Expiry blocks reads and updates immediately; stored
coordinates are cleared on the next owner list request. Stop, delivery
completion, partner revocation, and reassignment clear coordinates directly.
Direct Firestore access to location-share documents is denied.

Android and web Google Maps screens and foreground-only location sharing are
now scaffolded. Actual map tiles require separately restricted web and Android
keys and a billing-enabled Maps project; no credentials or Cloud settings were
changed. The shop currently has no verified map coordinates. Delivery
destinations are shown to authorized owners as saved address text; the app does
not send customer addresses to a geocoder or invent destination pins. No route
or ETA is returned. Location callables remain emulator-only under the existing
guard.

## Required before a production launch

- Design and review production Firestore rules and deploy them only after a
  separate approval. Keep direct client order and membership writes denied.
- Implement production Functions using production project configuration,
  App Check and abuse/rate controls, with the same server-side authorization.
  Keep emulator guards isolated to the emulator functions or retain equivalent
  strict environment separation.
- Move shop contact email to an owner-only document if it is not intended to be
  public to every signed-in customer.
- Verify Firebase phone provider, web authorized domains, Android SHA
  fingerprints, recovery/support flows, and Auth abuse protections in Console.
- Deploy and validate the checked-in indexes against production query plans.
- Select a real payment provider and implement trusted payment intents,
  signature-verified webhooks, idempotency, order/payment state transitions,
  refunds, reconciliation, and audit logging before claiming payment support.
- Add production monitoring, structured redacted logs, alerting, backup/restore
  procedures, privacy/retention policy, and an incident response plan.
- Integrate staff into the regular Android application only after a
  production-capable Functions API and regular-app Firebase target are approved.
  Current native staff access is isolated to the Stage 1 emulator app.

## Emulator runner

`npm run test:emulator` now delegates to the Functions runner, which builds
Functions, starts Auth/Firestore/Functions and runs both emulator suites. It
requires Java 21+, loopback access, and free emulator ports 5001, 8080, 9099,
4400, and 4500. Integration fixtures clear the isolated demo Firestore data, so
do not run them against an existing emulator session containing data you need.
