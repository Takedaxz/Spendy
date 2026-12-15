# ADR 0002 · Capture into a separate encrypted inbox

**Status** Accepted for Phase 0. Revisit after device evidence.

Run a Swift App Intent in the main app's target with background mode requested. It accepts the synthetic test source and writes an authenticated, encrypted record to a private directory with after-first-unlock file protection. The queue key is provisioned from the app and uses AfterFirstUnlockThisDeviceOnly. The SQLCipher probe uses a separate device-bound key accessible while the phone is unlocked. The queue can acknowledge an event only after writing succeeds.

The queue isolates background ingestion from foreground data protection, avoids a Swift accounting implementation and gives Phase 6 a replay boundary. Capture and processing can happen at different times. The production path must be idempotent across crashes and respect the parent's backup protocol; the spike tests capture and readback without draining. Foundation atomic writes help with process interruption; power-loss durability remains an empirical gate.

App Groups and an intent extension would require extra targets, entitlements, and migration work. Consider them only if device tests justify another process. Immediate native posting additionally needs shared schema and financial invariant parity. Keep the encrypted queue if those gates fail.

References [Apple runtime modes](https://developer.apple.com/documentation/appintents/configuring-the-runtime-behavior-of-your-app-intents), [Keychain accessibility](https://developer.apple.com/documentation/security/ksecattraccessibleafterfirstunlockthisdeviceonly), [file data protection](https://developer.apple.com/documentation/Foundation/FileProtectionType/completeUntilFirstUserAuthentication).
