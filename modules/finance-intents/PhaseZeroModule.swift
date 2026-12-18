import CryptoKit
public import ExpoModulesCore
import Foundation
import Security
import UserNotifications

public final class PhaseZeroModule: Module {
    public func definition() -> ModuleDefinition {
        Name("SpendyPhaseZero")
        Events("appLockChanged")

        AsyncFunction("getAppLockState") { [weak self] () async -> [String: Int] in
            await MainActor.run { [weak self] in
                let privacy = InteractivePrivacy.shared
                privacy.onChange = { [weak self] state in
                    self?.sendEvent("appLockChanged", state.mapValues { $0 as Any? })
                }
                return privacy.state
            }
        }

        AsyncFunction("authenticateApp") { () async -> String in
            await InteractivePrivacy.shared.authenticate()
        }

        AsyncFunction("revealAppContent") { (revision: Int) async in
            await InteractivePrivacy.shared.reveal(revision)
        }

        AsyncFunction("setAppLockTimeout") { (seconds: Int) async throws in
            try await InteractivePrivacy.shared.setTimeout(seconds)
        }

        AsyncFunction("lockApp") { () async throws in
            try await InteractivePrivacy.shared.lockNow()
        }

        AsyncFunction("prepareQueue") { () async throws in
            try await InteractivePrivacy.shared.requireAccess()
            let directory = try SyntheticCapture.queueDirectory()
            _ = try provisionProbeKey(
                SyntheticCapture.queueKey, in: directory,
                accessibility: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            )
        }

        AsyncFunction("inspectQueue") { () async throws -> String in
            try await InteractivePrivacy.shared.requireAccess()
            guard let key = try probeKey(SyntheticCapture.queueKey) else {
                throw PhaseZeroError.missingKey
            }
            let directory = try SyntheticCapture.queueDirectory()
            guard try directory.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true else {
                throw PhaseZeroError.filePolicy
            }
            let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
                .filter { $0.pathExtension == "capture" }
            let symmetricKey = SymmetricKey(data: key)
            let records: [SyntheticCapture] = try files.map { file in
                let attributes = try FileManager.default.attributesOfItem(atPath: file.path)
                guard attributes[.protectionKey] as? FileProtectionType == .completeUntilFirstUserAuthentication else {
                    throw PhaseZeroError.filePolicy
                }
                let bytes = try Data(contentsOf: file)
                guard bytes.range(of: Data(SyntheticCapture.body.utf8)) == nil else {
                    throw PhaseZeroError.invalidSeal
                }
                let box = try AES.GCM.SealedBox(combined: bytes)
                let plaintext = try AES.GCM.open(box, using: symmetricKey)
                var tampered = bytes
                let tagByte = tampered.index(before: tampered.endIndex)
                tampered[tagByte] ^= 1
                let tamperedBox = try AES.GCM.SealedBox(combined: tampered)
                do {
                    _ = try AES.GCM.open(tamperedBox, using: symmetricKey)
                    throw PhaseZeroError.invalidSeal
                } catch CryptoKitError.authenticationFailure {
                    // Reject a changed tag without touching the persisted sample.
                }
                let record = try JSONDecoder().decode(SyntheticCapture.self, from: plaintext)
                guard record.body == SyntheticCapture.body,
                      file.deletingPathExtension().lastPathComponent == record.id.uuidString else {
                    throw PhaseZeroError.invalidFixture
                }
                return record
            }
            guard let latest = records.max(by: { $0.capturedAt < $1.capturedAt }) else {
                return "Queue ready. No captures yet."
            }
            let mode = latest.background ? "background" : "foreground"
            let timestamp = latest.suppliedReceiptTime == nil ? "none" : "supplied"
            return "\(records.count) authenticated. Tamper check passed. Latest \(latest.id.uuidString), \(mode), receipt time \(timestamp)."
        }

        AsyncFunction("scheduleNotification") {
            try await InteractivePrivacy.shared.requireAccess()
            let center = UNUserNotificationCenter.current()
            guard try await center.requestAuthorization(options: [.alert]) else {
                throw PhaseZeroError.notificationsDenied
            }
            let content = UNMutableNotificationContent()
            content.title = SyntheticCapture.title
            content.body = SyntheticCapture.body
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 20, repeats: false)
            try await center.add(UNNotificationRequest(
                identifier: "spendy.phase-zero.synthetic", content: content, trigger: trigger
            ))
        }

        AsyncFunction("prepareDatabase") { () async throws -> [String: String] in
            try await InteractivePrivacy.shared.requireAccess()
            let directory = try probeDirectory("Database", protection: .complete)
            let key = try provisionProbeKey(
                "sqlcipher-v1", in: directory, accessibility: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            )
            return ["directory": directory.path, "key": key.map { String(format: "%02x", $0) }.joined()]
        }

        AsyncFunction("inspectDatabaseFile") { () async throws in
            try await InteractivePrivacy.shared.requireAccess()
            let directory = try probeDirectory("Database", protection: .complete)
            let file = directory.appendingPathComponent("spendy-probe.sqlite")
            let attributes = try FileManager.default.attributesOfItem(atPath: file.path)
            guard try directory.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true,
                  attributes[.protectionKey] as? FileProtectionType == .complete else {
                throw PhaseZeroError.filePolicy
            }
            let data = try Data(contentsOf: file)
            guard data.count >= 16, !data.starts(with: Data("SQLite format 3\0".utf8)),
                  data.range(of: Data(SyntheticCapture.body.utf8)) == nil else {
                throw PhaseZeroError.invalidSeal
            }
        }

        AsyncFunction("prepareSampleLedger") { () async throws -> [String: String] in
            try await InteractivePrivacy.shared.requireAccess()
            let directory = try probeDirectory("SampleLedgerV1", protection: .complete)
            let key = try provisionProbeKey(
                "sample-ledger-v1", in: directory, accessibility: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            )
            return ["directory": directory.path, "key": key.map { String(format: "%02x", $0) }.joined()]
        }

        AsyncFunction("prepareManualLedger") { () async throws -> [String: String] in
            try await InteractivePrivacy.shared.requireAccess()
            let directory = try probeDirectory("ManualLedger", protection: .complete)
            let key = try provisionProbeKey(
                "manual-ledger-v1", in: directory, accessibility: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            )
            return ["directory": directory.path, "key": key.map { String(format: "%02x", $0) }.joined()]
        }

        AsyncFunction("newLedgerCommandID") { UUID().uuidString }
    }
}
