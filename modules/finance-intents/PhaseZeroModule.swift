public import ExpoModulesCore
import Foundation
import Security
import UserNotifications

enum SpendyAppearance: String, Enumerable {
    case light
    case dark
}

public final class PhaseZeroModule: Module {
    private static let appearancePreference = "spendy.appearance"

    public func definition() -> ModuleDefinition {
        Name("SpendyPhaseZero")
        Events("appLockChanged", "geminiChunk")

        Function("getAppearancePreference") { () -> String? in
            let value = UserDefaults.standard.string(forKey: Self.appearancePreference)
            return value.flatMap(SpendyAppearance.init(rawValue:))?.rawValue
        }

        Function("setAppearancePreference") { (appearance: SpendyAppearance) in
            UserDefaults.standard.set(appearance.rawValue, forKey: Self.appearancePreference)
        }

        AsyncFunction("getAppLockState") { [weak self] () async -> [String: Int] in
            await MainActor.run { [weak self] in
                let privacy = InteractivePrivacy.shared
                privacy.onChange = { [weak self] state in
                    self?.sendEvent("appLockChanged", state.mapValues { $0 as Any? })
                }
                return privacy.state
            }
        }

        AsyncFunction("authenticateApp") { (automatically: Bool) async -> String in
            await InteractivePrivacy.shared.authenticate(automatically: automatically)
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

        AsyncFunction("backupRandomness") { () async throws -> String in
            try await InteractivePrivacy.shared.requireAccess()
            return try backupRandomness()
        }

        AsyncFunction("pickLedgerBackup") { () async throws -> String? in
            guard let file = try await BackupFiles.shared.pickBackup() else { return nil }
            try await InteractivePrivacy.shared.requireAccess()
            return try readBackupFile(file)
        }

        AsyncFunction("preparedWorkbookImport") { () async throws -> [String: String]? in
            try await InteractivePrivacy.shared.requireAccess()
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("spendy-workbook-import.spendybackup")
            guard let passphrase = ProcessInfo.processInfo.environment["SPENDY_WORKBOOK_TRANSFER_KEY"],
                  FileManager.default.fileExists(atPath: file.path) else { return nil }
            return ["file": try readBackupFile(file), "passphrase": passphrase]
        }

        AsyncFunction("removePreparedWorkbookImport") { () async throws in
            try await InteractivePrivacy.shared.requireAccess()
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("spendy-workbook-import.spendybackup")
            if FileManager.default.fileExists(atPath: file.path) {
                try FileManager.default.removeItem(at: file)
            }
        }

        AsyncFunction("saveLedgerExport") { (content: String, csv: Bool) async throws -> Bool in
            try await BackupFiles.shared.save(content, csv: csv)
        }

        AsyncFunction("geminiConfiguration") { () async throws -> [String: String] in
            try await GeminiAccess.shared.configuration()
        }

        AsyncFunction("saveGeminiKey") { (key: String) async throws in
            try await GeminiAccess.shared.saveKey(key)
        }

        AsyncFunction("removeGeminiKey") { () async throws in
            try await GeminiAccess.shared.removeKey()
        }

        AsyncFunction("chooseGeminiModel") { (model: String) async throws in
            try await GeminiAccess.shared.setModel(model)
        }

        AsyncFunction("geminiModels") { (token: String) async throws -> String in
            try await GeminiAccess.shared.listModels(token)
        }

        AsyncFunction("askGemini") { (model: String, body: String) async throws -> String in
            try await GeminiAccess.shared.generate(model: model, body: body)
        }

        AsyncFunction("askGeminiStream") { [weak self] (model: String, body: String) async throws -> String in
            try await GeminiAccess.shared.generateStream(model: model, body: body) { [weak self] raw in
                self?.sendEvent("geminiChunk", ["raw": raw])
            }
        }

        AsyncFunction("pickChatImages") { (limit: Int) async throws -> [[String: String]] in
            try await GeminiAccess.shared.pickImages(limit: limit)
        }

        AsyncFunction("cancelGeminiRequest") { () async in
            await GeminiAccess.shared.cancel()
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
            let records = try files.map { try readCapture($0, key: key, verifyTamper: true) }
            guard let latest = records.max(by: { $0.capturedAt < $1.capturedAt }) else {
                return "Queue ready. No captures yet."
            }
            let mode = latest.background ? "background" : "foreground"
            let timestamp = latest.suppliedReceiptTime == nil ? "none" : "supplied"
            return "\(records.count) authenticated. Tamper check passed. Latest \(latest.id.uuidString), \(mode), receipt time \(timestamp)."
        }

        AsyncFunction("captureInbox") { () async throws -> String in
            try await CaptureInbox.list()
        }

        AsyncFunction("setCaptureDismissed") { (id: String, dismissed: Bool) async throws -> String in
            try await CaptureInbox.setDismissed(id, dismissed: dismissed)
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
