# ADR 0001 · Phase 0 toolchain

**Status** Accepted for the spike. Signed native compatibility is pending.

Use Expo SDK 58 and its React Native 0.88 line, Expo Router, expo-sqlite with SQLCipher, and a custom development build. Use iOS 27 as the deployment target and the documented EAS Xcode 27.2 image for the first signed build. Use Expo prebuild and app-target inline Swift source for reproducibility. The lockfile pins the initial dependency graph. Promote these versions to the production baseline after device evidence.

Windows handles dependency checks and bundling. EAS macOS handles Xcode, signing and upload; an iPhone handles device tests. The provisional display name is Spendy and bundle ID is `com.spendy.phasezero`. Confirm ownership/availability before first registration, then keep the registered ID stable. A separate extension or versioned native project adds signing and maintenance work. Reconsider only if app-target execution or generated configuration fails the gate.

References [Expo SDK 58](https://expo.dev/sdk/58), [Expo inline modules](https://docs.expo.dev/modules/inline-modules-reference/), [EAS build images](https://docs.expo.dev/build-reference/infrastructure/), [Expo iOS submission](https://docs.expo.dev/submit/ios/).
