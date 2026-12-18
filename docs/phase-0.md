# Phase 0 validation runbook

## Compatibility reviewed December 15, 2026

| Boundary             | Documented or selected                                                                                                                                                                                                                                                                                                                                                   | Project-level evidence needed                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Expo / React Native  | Expo SDK 58 targets iOS 27 with React Native 0.88. The scaffold pins Expo 58.1.3, RN 0.88.2, React 19.3.0 and Node 22 on the documented EAS image. [SDK release](https://expo.dev/sdk/58), [SDK version matrix](https://docs.expo.dev/versions/)                                                                                                                         | Lockfile install, resolved config and iOS bundle on Windows, then signed archive.                                                                |
| Native Swift         | App-target inline modules use Expo generation. App Intents can request background execution; the OS chooses the effective mode. [Expo inline modules](https://docs.expo.dev/modules/inline-modules-reference/), [Apple runtime modes](https://developer.apple.com/documentation/appintents/configuring-the-runtime-behavior-of-your-app-intents)                         | Archive logs showing Swift compiler version, intent metadata extraction, registration, and native capture without Metro or a foreground app.     |
| Notification trigger | Apple documents app-specific notification automation and keyword filters. [WWDC Shortcuts session](https://developer.apple.com/videos/play/wwdc2026/310/)                                                                                                                                                                                                                | Test field mapping, permission, OS states and independent synthetic source. Per-bank payloads need later consented validation.                   |
| SQLCipher            | expo-sqlite 58 supports `useSQLCipher` in custom native builds. Unmodified SQLite can silently ignore `PRAGMA key`, so the harness checks `cipher_version` first. [Expo SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/), [SQLCipher API](https://www.zetetic.net/sqlcipher/sqlcipher-api/)                                                                   | Run against the signed development and store builds. Check encrypted bytes, integrity, wrong key rejection, lock, reopen and exclusion metadata. |
| EAS / TestFlight     | The profiles use the EAS Xcode 27.2 image. EAS supports Windows-initiated submission, and Apple allows TestFlight builds up to 90 days. [EAS images](https://docs.expo.dev/build-reference/infrastructure/), [Expo Submit](https://docs.expo.dev/submit/ios/), [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/) | Prove this app archives, submits, processes, installs, runs its intent, and retains dummy data and keys across two store builds.                 |

## Evidence from this workspace

- Windows with Node 22.23.4 passed TypeScript, ESLint, Prettier, Expo dependency checks, and iOS JavaScript/Hermes export. Expo introspection emitted the iOS 27 deployment target and SQLCipher Podfile property. The Expo Swift source scanner selected both files and discovered `PhaseZeroModule`.
- EAS CLI 28.3.1 verified the link to `@takedaxzs-team/takedaxz`. The development build reached iOS credential resolution and stopped because the project has no suitable internal-distribution credentials. A signed EAS archive is still pending.
- The lock uses a Babel 7.29.19 override because the registry offered Babel core 7.29.20 without a matching helpers release. React DOM is pinned to the Expo-matched React version for Router's dependency graph. Revisit the Babel override when its dependency range resolves from the registry.

### iPhone 17 simulator on December 16, 2026

Xcode 27.2 built and ran commit `3ca6d70` on the iOS 27.2 simulator (build `24B8117`). The app exposed **Capture Synthetic Financial Notification** in Shortcuts.

| Check              | Observed                                                                                                                                                                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual capture     | The invalid body returned `INVALID_SYNTHETIC_FIXTURE`. The valid body returned receipt `E23144D8-0583-45A3-9683-248BEDB5D807`. The queue contained one file with that receipt ID. Its bytes were unchanged after restarting Spendy, and the synthetic plaintext marker was absent.           |
| Queue inspection   | The app initialized and inspected an empty queue. Inspection after the valid capture returned `UNEXPECTED_FILE_POLICY`. A diagnostic run inside the simulator confirmed the queue directory was excluded from backup and the capture file's protection attribute was unreported.             |
| SQLCipher storage  | The probe created the database file without SQLite's plaintext header. It then returned `UNEXPECTED_FILE_POLICY`. The database directory was excluded from backup and the file's protection attribute was unreported. Wrong-key rejection, readback, and page integrity were not reached.    |
| Local notification | Permission was granted. The system returned an error when adding the notification request, including on retry. The app displayed `NATIVE_OR_STORAGE_ERROR`, and the system log did not expose the underlying error code. Notification delivery and the automation trigger were not verified. |

### Physical iPhone 17 on December 16, 2026

In the current app, open **Home → Settings → Developer checks** to reach the Phase 0 controls.

Xcode 27.2 built and installed a locally signed Spendy development build on an iPhone 17 running iOS 27.2.1. The app launched and fetched its code from Metro. The tester ran **Run SQLCipher probe** and reported “SQLCipher readback and integrity passed. Wrong key rejected. File policy verified.” This result covers the local development build. The TestFlight probe and a separate device lock and backup behavior check remain pending.

On the same iPhone, the tester ran **Inspect encrypted queue** and reported “Queue ready. No captures yet.” The device file listing confirmed that the queue was empty. Shortcuts subsequently returned `INVALID_SYNTHETIC_FIXTURE` for invalid input, and the queue still contained zero files. After retrying with the valid sample, the tester reported two authenticated captures and a passing tamper check. The latest capture reported background execution and no supplied receipt time. The device file listing confirmed both files before and after restarting Spendy, including the latest receipt `A3E682CF-C424-47A4-9F4B-C2C65ACDA390`.

The tester reported that the scheduled **Spendy synthetic** alert appeared on the iPhone before enabling the notification automation. The automation then used a Spendy notification trigger, a matching title filter, and a fixed synthetic body in the capture action. The device queue held four files before the scheduled-alert test and five afterward. The new file was `AE2ADA9E-2C57-48FC-80F5-49C9CA953D8D`. This verifies the trigger with a fixed body. Mapping the delivered notification body and testing other device states remain pending.

After attempting to replace the fixed body with a variable, the tester reported `INVALID_SYNTHETIC_FIXTURE`. The device still listed five queue files. The exact notification property selected and the value passed to the action remain unverified. Further notification body mapping tests were deferred at the owner's request.

Xcode also built and installed a locally signed Release build with its JavaScript bundled in the app. The development and Release builds had matching app and Keychain identifiers. The five capture files and the SQLCipher database retained their filenames, sizes, and modification times across the installation. After reconnecting the iPhone over USB, the Release app launched and its process was running while Metro was stopped. The tester confirmed the five retained captures authenticated in the Release app. The Release SQLCipher readback and TestFlight checks remain pending.

## Signed builds from Windows

Use an Expo account with project access, an Apple Developer Program team with signing/App Store Connect permissions, a confirmed bundle ID and an iPhone on iOS 27. Set up App Store Connect encryption export responses for the actual binary. SQLCipher and the CryptoKit queue are included; the scaffold makes no exemption declaration. Keep credential artifacts outside the project and record only redacted run identifiers. [Apple export compliance](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/).

1. Use EAS's standard Git workflow. For a local copy without Git, set `$env:EAS_NO_VCS = '1'` in the build shell. Link the chosen Expo project after the bundle ID is agreed. Use owner-managed credentials through Expo and App Store Connect. [EAS project upload](https://docs.expo.dev/build-reference/project-upload/).
2. Register the iPhone, then run the development build. Install it from the EAS link and use `npm start` over LAN for the interactive harness. Record the EAS build ID, Xcode/Swift versions, installed iOS version and device model.

   ```powershell
   npm exec -- eas device:create
   npm exec -- eas build --platform ios --profile development
   ```

3. Create/select the matching App Store Connect app record and build the store archive. Submit the specific EAS build ID, complete App Store Connect processing, and assign an internal tester.

   ```powershell
   npm exec -- eas build --platform ios --profile production
   npm exec -- eas submit --platform ios --profile production --id BUILD_ID
   ```

4. Install in TestFlight and run the probes offline. Repeat with a higher build number and the same team and bundle identifier. Inspect the inbox before scheduling new captures and run SQLCipher after upgrading. Keep a replacement build available before expiry when actively testing.

## Shortcuts and notification tests

1. Open the harness and choose **Prepare encrypted queue**. In Shortcuts, create a manual shortcut with **Capture Synthetic Financial Notification**. Set Source to `synthetic`, Body to `SYNTHETIC ฿123.45 debit`, and leave the optional fields blank. Run and compare the returned queue UUID with **Inspect encrypted queue**. Change Body to an invalid synthetic value and confirm the count stays unchanged.
2. Create a notification automation for Spendy with a `SYNTHETIC` filter, if offered, and choose immediate execution if available. Add the same action. Map the notification Body variable where available, and the optional Title to `Spendy synthetic` or a matching Title variable. Leave Receipt Time blank unless the trigger supplies a date. Use a constant Body only as a separate trigger control and mark payload extraction untested in that run.
3. Select **Schedule synthetic notification**, leave the app within 20 seconds, and inspect the queue afterward. Repeat using a second app under your control that can emit the exact synthetic message. Record the available input fields, receipt result, latest UUID, actual runtime mode and observed presentation. If same-app notification delivery or the trigger fails, use the independent source to isolate the behavior.
4. Repeat on the store build with Metro disconnected. Run unlocked foreground, background, locked after first unlock, terminated by OS where reproducible, explicitly force-quit, reboot before first unlock (an independent source must emit), and reboot after first unlock. Repeat with previews hidden and notification permission denied. When the trigger cannot run, record the observed OS behavior. A success requires an authenticated persisted record with a matching UUID when available.

## Storage and update matrix

| Scenario                                                  | Accept when                                                                                                                                                                                                         | Observed                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| First launch, manual intent and invalid input             | Valid fixture queues durably and reads back. Invalid fixture produces no receipt or new file.                                                                                                                       | Passed on the local iPhone 17 development build.                                                     |
| Initial provisioning absent / first unlock pending        | Intent fails or iOS prevents it from running. No success without a persisted authenticated record.                                                                                                                  | Pending iPhone                                                                                       |
| Trigger field/state matrix                                | Measured fields and durable outcomes per state; explicitly mark uncertain steps and undelivered notifications.                                                                                                      | Spendy notification triggered a capture with a fixed body. Payload mapping and other states pending. |
| Queue protection and interruption                         | Ciphertext authenticates and rejects a tampered in-memory copy. Check directory exclusion, file protection and process restart. Test write interruption with XCTest or a signed diagnostic build before production. | Both files survived restart. Reinspection after restart and write interruption are pending.          |
| SQLCipher                                                 | Cipher build detected, protected/excluded directory, encrypted file header, wrong key fails, correct key reopens and pages verify. Inspect inherited file protection and backup behavior on device.                 | Local iPhone development probe passed. Additional device and TestFlight checks pending.              |
| Development archive / TestFlight store archive and update | Both binaries install; intent works; TestFlight offline probe passes and prior synthetic files remain readable after update.                                                                                        | Pending signing and iPhone                                                                           |

Success criteria cover the exact signed build and device tested. For production, add queue fault injection, denial/retry evidence, XCTest, and Phase 3 snapshot/restore tests. Deferred foreground processing remains the baseline. No bank parser or ledger posting is exercised by this harness.
