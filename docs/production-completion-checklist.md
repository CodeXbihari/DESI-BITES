# DESI BITES production completion checklist

Status snapshot: 29 November 2026. This is an implementation and setup guide,
not evidence of deployment or external account configuration. No production
Firebase resources were read or changed in this work.

## Implementation checklist in dependency order

1. **Production Firebase configuration and architecture — prepared.** Production
   client and Admin paths are pinned to `desi-bytes-dbc89`; emulator endpoints
   remain separately guarded. Web production requires public Firebase/App Check
   configuration. Android production checks that its registered Google
   Services file names the pinned project. No secrets or provider keys are in
   the repository.
2. **Customer menu and ordering backend — implemented with launch gates.** The
   client reads the owner-provisioned shop, active categories, and published
   menu items from Firestore. Quotes use server-side menu/address data. Order
   confirmation requires a verified paid payment in production. The 122-item
   JSON catalog is the import source; no item or price was changed.
3. **Quotation and order history — implemented.** Production quote, customer
   order lookup, and customer history use the configured shop and authenticated
   Firebase identity. Delivery quotes fail closed unless an active owner-defined
   zone matches the saved address pincode.
4. **Payment architecture — Razorpay code prepared, account activation blocked.**
   The selected provider has a server-created order adapter, browser and native
   checkout bridges, HMAC signature verification followed by server-side
   payment fetch, signed raw-body webhook validation, event deduplication,
   pending/failed/paid/refunded states, duplicate-capture records, and an
   idempotent partial/full refund callable. An owner payment ledger and
   reconciliation callable are available; reconciliation is owner-triggered,
   not scheduled. Production order confirmation consumes a
   verified paid intent and is bound to the same server secrets. The three
   Razorpay secrets are not configured, so payment and order confirmation fail
   closed until merchant setup. Razorpay merchant setup, webhook configuration,
   sandbox validation and owner-approved live activation remain outstanding.
5. **Owner/admin operations — implemented with production paid-order gates.**
   The owner console routes through production callables outside the emulator.
   Owners can create menu items and categories, edit and deactivate categories,
   manage orders, and save shop/delivery settings. Categories are deactivated
   rather than hard-deleted so existing menu references are not orphaned.
   Delivery cannot be enabled until at least one owner-configured active zone
   with validated pincodes exists; quote handling independently fails closed
   for unmatched pincodes and unmet minimums.
   The owner must supply verified menu/shop policy and use the import/bootstrap
   process before opening orders.
6. **Staff and delivery operations — implemented.** Production staff
   mutations use authenticated callables and paid-order checks. Staff
   provisioning remains owner-controlled. Android staff UI is part of the
   existing app wiring, but an end-to-end production staff login and assignment
   have not been tested.
7. **Maps and location sharing — code implemented.** Location
   callables use the production runtime outside the explicit emulator. Map tiles
   require restricted web and Android Maps keys and billing. The shop’s verified
   coordinates and real delivery destinations still need owner configuration;
   no route or ETA is fabricated.
8. **Notifications and token management — implemented for Web and Android.** Registration,
   preference management, trusted order-event outbox and FCM dispatch use
   server-side paths. Web uses the Firebase Web Push VAPID key and root service
   worker; Android uses native FCM. Real delivery requires production App Check,
   Firebase Cloud Messaging configuration, valid app registrations, and
   platform notification permission. This has not been deployed or verified.
9. **Authentication and owner provisioning — source/config prepared.** Existing
   Firebase phone authentication and the MSG91 customer OTP callables are
   separated from the demo emulator. The production shop bootstrap requires an
   already verified Firebase owner UID and never grants membership based on a
   client claim. Firebase phone provider, domains, app registrations, signing
   fingerprints, MSG91 credentials and abuse limits must be configured by the
   owner.
10. **Firestore rules and indexes — candidate validated locally.** The
    separate `firestore.production.rules` denies direct order, menu, membership,
    location, payment and notification writes. `firestore.indexes.json` contains
    query and TTL definitions. Production rules passed isolated rules-emulator
    checks; a static artifact validator checks deployment targets, required
    composite indexes and TTL fields. Indexes/rules have not been deployed or
    validated against production data/query plans.
11. **Web hosting — deployment configuration prepared.** `firebase.production.json`
    targets the production Functions codebase, rules/indexes and Hosting `dist`
    with SPA rewrite and security headers. A local web export succeeded;
    hosting deployment has not been run.
12. **Android production build — EAS configuration prepared.** `eas.json` has a
    production Android App Bundle profile. The local debug APK build succeeded;
    this development artifact is not a production release. A registered
    production `google-services.json`, restricted Maps key, App Check
    registration and external EAS environment values are still required.
13. **Operations, logging, backup and recovery — implementation/documentation
    prepared.** Payment webhook failures emit structured, redacted event/code
    logs and transient errors return retryable HTTP status. The recovery runbook
    is in `docs/operations-recovery.md`. Production alert policies, export
    schedule/bucket, retention policy, incident contacts and restore drill still
    require owner/cloud-operator setup and external verification.

## Owner decisions and setup still required

1. Create and verify the Razorpay merchant account. After sandbox credentials
   are issued, configure Firebase Functions secrets `RAZORPAY_KEY_ID`,
   `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` using the corresponding
   Razorpay test credentials. For example, run `firebase functions:secrets:set
   RAZORPAY_KEY_ID --project desi-bytes-dbc89` and repeat for each secret, in an
   approved environment that will not record the entered value. This repository
   does not contain or set them. Start with test credentials; replace them with
   live credentials only after sandbox sign-off and owner release approval.
2. Configure the Razorpay webhook to the deployed `paymentProviderWebhook`
   function URL in `us-central1`, use the exact webhook secret stored above, and
   subscribe to `payment.captured`, `payment.failed`, `payment.authorized`,
   `order.paid`, and `refund.processed`. Verify signatures and retry behavior in
   the separate sandbox milestone. Razorpay checkout signatures use the server
   secret, and payment capture is confirmed with a server-side API fetch;
   webhook signatures use the separately configured webhook secret.
3. Confirm merchant capture/settlement settings, refund permissions, webhook
   delivery, sandbox success/failure paths, and an operational reconciliation
   schedule. The owner can trigger reconciliation from the payment ledger; an
   automated schedule is not configured.
4. Choose the real shop ID/name, verified owner UID, contact details, timezone,
   and shop coordinates. Configure Firebase Auth/Phone, web authorized domains,
   App Check, Android app registration/signing fingerprints, MSG91, and FCM.
5. Set delivery policy in the owner console: active zone names and pincodes,
   fee in paise, optional free-delivery threshold, minimum order, and whether
   delivery is enabled. Empty zones disable delivery quotations. No boundary,
   fee, threshold, or minimum has been assumed.
6. Set production web Firebase public values, App Check site key, shop ID, Maps
   web key; register a restricted Android Maps key and provide the registered
   Android Firebase file. Keep secrets out of source control.
7. Review the production rules and indexes against the real query/schema, import
   and reconcile the 122 catalog entries, provision the verified owner, and
   complete the separate functional, emulator, payment sandbox and device test
   milestone before an independently approved deployment.

## Menu bootstrap and hosting/build preparation

The one-time bootstrap is deliberately non-overwriting. First review the script,
then run its `--dry-run` with the owner-selected project/shop/UID values. Its
`--apply` mode writes only if the shop does not already exist, imports the
current 122-item catalog, starts with order acceptance and delivery disabled,
and keeps private contact details in an owner-only document. Do not use `--apply`
until those values and the imported output are approved.

For a later approved release, build web assets with `npx expo export --platform
web --output-dir dist`; prepare Android with the `production` EAS profile. The
provided Firebase config is explicit: `firebase --config
firebase.production.json --project desi-bytes-dbc89 ...`. Do not run a deploy
until the separate test milestone and release approval are complete.

## Current boundaries

- Local mock/demo presentation data and emulator testing paths remain available
  only in their existing development configurations.
- Production must not silently fall back to demo shop IDs or emulator services.
- Cancellation is operator-controlled: owners can reject a newly placed order,
  cancel an active pickup/delivery order, and delivery staff can cancel their
  active assignment through the lifecycle. Customers cannot directly cancel an
  order; no customer cancellation/refund policy has been assumed. Paid-order
  refunds are a separate owner action in the payment ledger.
- Razorpay is selected in code but no payment provider account is configured or
  active here; no order can be marked paid by the client.
- No production Firebase resource, account, payment provider, SMS, FCM message,
  web deployment, or Android release was created or changed in this work.
- The isolated backend/rules emulator suite passed. Physical Web/Android device
  checks, real FCM delivery, MSG91 verification, Razorpay sandbox scenarios,
  production-project rule/index rollout checks and live payment activation have
  not been run; they require the dedicated account and release milestone.

## Dependency audit snapshot

`npm audit` was rerun against the npm advisory service after updating
`@grpc/grpc-js` to `^1.14.7`. The initial 10 high findings were eliminated; the
current report has 16 moderate, 0 high, and 0 critical findings. The remaining
affected package set is `@expo/fingerprint`, `@google-cloud/pubsub`,
`@opentelemetry/core`, `archiver`, `archiver-utils`, `exegesis`, `expo`,
`firebase-tools`, `gaxios`, `gcp-metadata`, `glob`, `google-gax`, `minimatch`,
`rimraf`, `uuid`, and `zip-stream`. `npm audit --omit=dev` narrows this to 3
moderate report entries (`expo`, `@expo/fingerprint`, `minimatch`), through the
Expo fingerprinting dependency path; 13 entries are in the dev-only Firebase
CLI/Google tooling path. The affected dependency paths are `expo →
@expo/fingerprint → minimatch`; `firebase-tools → @google-cloud/pubsub →
@opentelemetry/core`; `firebase-tools → archiver → archiver-utils/zip-stream →
glob/minimatch`; `firebase-tools → exegesis → glob/minimatch`; and
`firebase-tools → gaxios → rimraf/uuid` (with `gaxios` also under
`google-gax → gcp-metadata`). This is dependency-tree classification, not proof
that the fingerprinting path is absent from every build workflow. npm proposes
a major Expo/CLI change for transitive remediation. `minimatch`'s patched
release is a major ESM transition and is used from a CommonJS fingerprinting
path. No broad override or major toolchain downgrade was applied because that
would risk Expo/CLI compatibility; re-evaluate with a coordinated toolchain
update. The gRPC advisory was fixed with the compatible root override and
lockfile update.

The Stage 5 emulator suite passed with **67 passed, 0 failed, 1 skipped**. Its
single skip is the Stage 1-only catalog seeder, deliberately excluded from the
isolated Stage 5 test boundary. Java 21.0.13 was already installed and was
selected only for the test command. The listener on port 8080 is PID 56065, a
Firestore emulator for `demo-desiibites-stage1` using `firestore.rules`; it was
not stopped, signaled, or cleared. The Stage 1 runner was not run because that
live listener owns the runner's required port. Stage 5 used separate ephemeral
ports and a synthetic project; its test fixtures were confined to that
disposable emulator instance.
