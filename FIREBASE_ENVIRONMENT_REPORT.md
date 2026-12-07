# Firebase environment isolation report

Updated 7 December 2026 (IST).

| Environment | Firebase project in local native config | Status |
| --- | --- | --- |
| Stage 1 Android | `demo-desiibites-stage1` | Placeholder ID; no staging service-account credentials, device token or successful FCM delivery is evidenced. |
| Production Android | `desi-bytes-dbc89` | Existing production config. No production notification was sent or changed. |

A separate Firebase staging project does not yet exist in verified configuration. The staging dispatcher source is now explicitly isolated and rejects project mismatch, use of the production Firebase project, empty/malformed synthetic UID allowlists and empty/malformed SHA-256 device-token allowlists. It also checks that each delivery token remains registered to the allowed synthetic account. These checks are covered by seven local regression tests. The dispatcher is not deployed.

Manual work: create Firebase staging project; register `com.desi.app.stage1`; add authorized test device; replace only Stage 1 Google Services file with the real staging app config; configure a dedicated least-privilege FCM service account in Supabase staging secrets; populate exact synthetic UID/device-token-hash allowlists. No production service-account file or token may be reused.
