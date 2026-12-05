# Day 3 device verification

Evidence date: December 5, 2026, Asia/Kolkata. Scope: staging only.

- Source: a476f5246b642fdcf74263aef783761d94fd7ba8 in /tmp/desii-stage3-reviewed-build; 648 source files with native source hashes recorded in docs/day3-staging-build-source.json. Existing earlier auth code copied unchanged, not approved for production.
- Build: stage3-a476f524; com.desi.app.stage1; versionName 1.0.0, versionCode 1. `:app:assembleStage1 -PreactNativeArchitectures=arm64-v8a --offline` succeeded, 458 tasks. Android Studio JBR 25 / Gradle 9.4.1. No native regeneration or app-ID change.
- Artifact: /tmp/desii-stage3-reviewed-build/android/app/build/outputs/apk/stage1/app-stage1.apk. SHA256 a2e63f466c7753edc2a311548e279c80a85c3fbfcca833999c393e00380167d8. Standard debug signer; development client requires Metro. Not a standalone production APK.
- Installed using in-place replacement without clearing data on Android emulator and authorized USB RMX5268 phone. Separate Metro port 8102, explicit staging env, ADB reverse; both processes started and email entry screen rendered without a displayed runtime error in captured views.
- Screenshots: /tmp/desii-day3-fresh-emulator.png and /tmp/desii-day3-fresh-phone.png. These files and build logs are temporary local evidence, not guaranteed durable after temporary-directory cleanup. Native inputs and checksum manifest are saved in the repository.
- Help tap probe did not show an observed destination; do not count navigation as passed. Phone screenshot has the create-account area below the fold; full scrolling, keyboard and overflow acceptance remain untested.
- No OTP sent, login modified or genuine session fabricated. Customer menu/profile, owner dashboard, agent assignment, navigation/GPS/background, Realtime, payments and notifications remain blocked or untested. No device-level backend success is inferred from an entry screen.
- Shared audited dependencies and existing Gradle caches were used; this is not an independently reproduced clean dependency installation. No production release build/signing acceptance.

## Temporary demo authentication follow-up

A demo-enabled stage1 APK was built and installed. On the prior installed build, emulator Customer 1 signed in through the provider and reached the protected profile (`qa3-customer-a`) and customer home. The home showed delivery unavailable, matching the staging feature flag. No populated dish card, checkout, owner screen, or delivery screen was visually accepted. The physical phone remains behind AVG's suspicious-app warning; no settings were changed or warning bypassed. The final metadata-corrected APK installed on the emulator; the first foreground capture showed the app loading, so the final APK's protected screen remains unverified pending a fresh launch/Metro load. See STAGING_DEMO_REPORT.md for precise scope.

## Day 3 continuation native build

The current workspace completed android/gradlew --offline --no-daemon :app:assembleStage1 successfully (476 actionable tasks). This is a debug Stage 1 development build, not a signed release. Owner and delivery screens were not visually accepted because an Android security warning appeared. The warning was not dismissed or bypassed. Physical protected acceptance remains unverified; no complete ordering workflow is claimed.
