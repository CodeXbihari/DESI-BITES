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

## Day 4 continuation — December 7, 2026

- The authorized Android emulator `emulator-5554` was confirmed to have `com.desi.app.stage1` installed and was explicitly launched with the staging Metro bundle on port 8193. The app JS bundle completed and ran; the native package remained in the foreground.
- The app stayed on the branded loading screen. Sanitized React Native logs showed DNS resolution failure for the staging Supabase host `wfjsjsmbesykvvbcsqft.supabase.co` (`UnknownHostException`). This is the observed immediate blocker; no claim is made about the upstream cause (emulator network, DNS, or project hostname state).
- No device customer menu/cart/checkout, owner, or delivery-agent workflow was completed in this session. The emulator did not show a security warning. No order was created.
- The source change adds account-scoped cart persistence; it was not confirmed across app relaunch on a connected staging session. Cart persistence is locally unit-tested only.
- `:app:assembleStage1` rebuilt successfully with 476 actionable tasks. The output is a debug/development artifact, not a signed production APK. It was not installed during this continuation.
- Physical Android phone remains disconnected. No physical-device verification is claimed.

## Emulator continuation — 7 December 2026 (IST)

The emulator was cold-restarted without wiping data and Stage 1 reopened. A server-verified owner dashboard rendered, then the customer UI route displayed staging synthetic menu items. This proves application-level staging reads worked at that time; it does not prove customer-role authentication. Cart UI checks: added Dish 1 (₹60), incremented to 2 (₹120), decremented twice to empty; all states were visible in native screenshots. After force-stop without clearing app data, deep-link relaunch displayed Android's chooser for “Desi Bites” and “Desi Bites — Emulator.” Per instruction to stop on unexpected app selection, no choice was made. Cart persistence, account-switch isolation, checkout/address workflow, physical-device behavior, orders and payments are not verified. No security warning appeared during this sequence.

Build verification: offline `:app:assembleStage1` completed successfully (476 actionable tasks). Artifact remains the Stage 1 debug/development variant. The relaunch chooser issue is unchanged.

## Day 5 follow-through — 7 December 2026

Host staging health is now HTTP 200. The Stage 1 emulator rendered a server-verified owner screen and synthetic menu. Native cart add/quantity/remove were visible. On restart Android presented two similarly named handlers; interaction stopped. Cart restoration/account-switch isolation remain unverified. Stage 1 build passed; physical-device and actual delivery-agent transitions were not tested.

## Day 5 follow-through — 8 December 2026 (IST)

- Confirmed the emulator target was `emulator-5554` and the Stage 1 package was in the foreground before app launch. The previous development build's Metro request used the local HTTP runtime port; ADB forwarding for 8193/8091 existed, so port forwarding was not the cause of Android's security warning.
- Built a self-contained `stage1Standalone` APK. APK inspection confirmed package `com.desi.app.stage1`, embedded JS bundle, `debuggable=false`, `allowBackup=false`, and merged `usesCleartextTraffic=false`. Installed via in-place replacement without clearing app data.
- Device launch returned to the Android launcher. Crash-only log evidence: native SIGSEGV while React Native Fabric registered `RNSFormSheetHostProps` from `react-native-screens`. Retesting `react-native-screens` 4.31.0 reproduced the same crash; dependency restored to the SDK-recommended 4.30.1.
- The local development HTTP warning was avoided by the bundle, but the app launch remains **failed**. No payment page or checkout was reached. Do not treat the APK build as application acceptance.
- Owner `shop_members` UI issue could not be retested because app startup fails. Earlier hosted owner membership/RLS verification remains evidence that the backend query itself can pass; UI/client mismatch is unresolved.
- Physical Android device was not connected/used. No customer, owner, delivery, cart restoration, checkout, payment, navigation or lifecycle pass is claimed for this date.

## Authoritative Stage 1 standalone retest — 8 December 2026 (IST)

- Rebuilt and in-place installed `com.desi.app.stage1` with bundled standalone JS. Build succeeded; the app opened on `emulator-5554` without Metro, cleartext traffic, warning bypass or observed SIGSEGV. This supersedes the earlier launch-crash result above.
- Existing synthetic Customer 1 session displayed the ₹200 paid order in Active Order and History, including line items and synthetic delivery address.
- Existing synthetic Owner 1 session displayed `Server verified`, loaded the same order, accepted it, advanced it through Preparing, Packed and Food ready, and assigned the synthetic agent.
- Existing synthetic Delivery Agent 1 authenticated, received `SERVER VERIFIED DELIVERY ACCESS`, saw the assignment, accepted it, marked Picked up, moved it Out for Delivery and completed it. Delivery History showed Delivered. Customer 1 then reopened Orders and saw the same order as `Delivery · Delivered` and `Payment: Paid`. The Mappls route link opened its HTTPS browser fallback; native turn-by-turn navigation and live Realtime while the screen was open were not established.
- Staging synthetic accounts only; no physical phone, production login/data or notification send. Session persistence across logout/restart is not verified.

## Final verification continuation — 8 December 2026 (IST)

- Fresh Stage1Standalone Gradle build: **BUILD SUCCESSFUL**, 814 actionable tasks (43 executed, 771 up-to-date). Artifact: `android/app/build/outputs/apk/stage1Standalone/app-stage1Standalone.apk` (101 MB).
- ADB confirmed `emulator-5554` and pre-install foreground package `com.desi.app.stage1`. APK installed using `adb install -r` (in-place, no data clear) and explicit MainActivity launch completed. After Android's temporary package-update overlay, `com.desi.app.stage1/com.desi.app.MainActivity` was foreground and package process remained alive. The inspected log window contained no fatal exception or SIGSEGV.
- This confirms process-level emulator launch only. Android Studio exposed Device Manager, not a visual emulator window in this session. No new screen-level UI workflow, checkout, payment, GPS, or notification behavior was claimed. No physical handset was available/verified.
# 2026-12-08 device check

- `adb devices -l` found only `emulator-5554`; no physical device is connected.
- Read-only foreground check identified `com.desi.app.stage1/com.desi.app.MainActivity`. Screenshot showed the Stage 1 customer home, synthetic menu and pre-existing ₹200 estimated cart. No warning was present in the captured screen. No interaction, cart change, checkout, order or payment occurred.
- Emulator launch/menu visibility is verified for this observation; payment, owner/agent workflows, GPS, FCM and physical-device behavior remain unverified.
# Final device check — 9 December 2026

- Stage 1 standalone Android build passed: 814 tasks, 37 executed and 777 up-to-date.
- ADB currently sees a USB device but reports it **unauthorized**; no emulator is attached in this check. No app workflow was run and no security prompt was bypassed. Unlock the device and accept its USB debugging authorization prompt for this computer before retesting.
- Prior 8 Dec emulator screenshot verified only Stage 1 customer home/menu and the visible cart estimate. Checkout/payment, owner/agent, order status, GPS permission, FCM, native navigation, network recovery and physical-device stability are not newly verified.
- Android staging readiness remains **PARTIAL**.

### Recheck — 9 December 2026

The Stage1Standalone build passed again (814 actionable Gradle tasks; 31 executed). ADB daemon started, then listed the USB device as **unauthorized**. No install or device interaction was performed. The owner must unlock the phone and accept its USB debugging authorization prompt for this computer. Do not bypass any separate security warning.

The latest read-only ADB inventory confirms the phone remains `unauthorized`. Keep it unlocked, reconnect the data cable, ensure USB debugging is enabled, and accept the RSA prompt for this computer. No install or workflow test was attempted.

## Final blocker follow-up — 9 December 2026

ADB reports the USB phone authorized. A staging Stage1 APK was installed earlier and the `STAGING — DEMO AUTHENTICATION` account-picker screen was visually verified. The user then reported demo sign-in failure. A subsequent foreground check showed WhatsApp, so device interaction stopped without switching apps. No protected workflow is newly verified, and the current UI error-mapping change has not been rebuilt/installed. Host-side Supabase DNS fails; device hostname ping succeeds but does not establish HTTPS/Auth. Android status remains **PARTIAL**.

A new Stage1Standalone APK containing the local staging-auth diagnostic change built successfully (814 actionable tasks; 31 executed). It was not installed or opened because the phone was in WhatsApp at the safety check. The current device result remains PARTIAL and the latest error screen is not verified.

## Staging authentication recovery — 9 December 2026

Authorized ADB target verified. Latest Stage1Standalone APK reinstalled in place (`adb install -r` succeeded; app data preserved); picker visible. Bundle inspection confirmed expected staging URL/public publishable key and the updated diagnostic text, without exposing values. Read-only Android Chrome health request showed “Connection is secure” and an Auth JSON “No API key found in request” response because no key was sent in this diagnostic. Thus device DNS/TLS and endpoint response are verified; the health check does not verify the app’s keyed auth request. No credential attempt was completed on the updated build yet. Android remains **PARTIAL**.
