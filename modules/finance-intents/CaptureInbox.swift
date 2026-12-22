import CryptoKit
import Foundation

enum CaptureInboxState: String, Codable {
    case pending = "capture"
    case dismissed = "reviewed"
}

struct CaptureInboxItem: Encodable {
    let id: UUID
    let source: String
    let title: String?
    let body: String
    let capturedAt: Date
    let suppliedReceiptTime: Date?
    let background: Bool
    let state: CaptureInboxState
}

struct CaptureInboxSnapshot: Encodable {
    let items: [CaptureInboxItem]
    let unreadableCount: Int
}

@MainActor
enum CaptureInbox {
    static func list() throws -> String {
        try InteractivePrivacy.shared.requireAccess()
        let directory = try SyntheticCapture.queueDirectory()
        let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
        let candidates = files.filter { CaptureInboxState(rawValue: $0.pathExtension) != nil }
        let key = try probeKey(SyntheticCapture.queueKey)
        if key == nil && !candidates.isEmpty { throw PhaseZeroError.missingKey }

        var entries: [CaptureInboxItem] = []
        var unreadable = 0
        if let key {
            for file in candidates {
                guard let state = CaptureInboxState(rawValue: file.pathExtension) else { continue }
                do {
                    let capture = try readCapture(file, key: key)
                    entries.append(CaptureInboxItem(
                        id: capture.id,
                        source: capture.source ?? SyntheticCapture.source,
                        title: capture.notificationTitle,
                        body: capture.body,
                        capturedAt: capture.capturedAt,
                        suppliedReceiptTime: capture.suppliedReceiptTime,
                        background: capture.background,
                        state: state
                    ))
                } catch {
                    unreadable += 1
                }
            }
        }
        entries.sort {
            if $0.capturedAt == $1.capturedAt { return $0.id.uuidString < $1.id.uuidString }
            return $0.capturedAt > $1.capturedAt
        }
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        let snapshot = CaptureInboxSnapshot(items: entries, unreadableCount: unreadable)
        return String(decoding: try encoder.encode(snapshot), as: UTF8.self)
    }

    static func setDismissed(_ identifier: String, dismissed: Bool) throws -> String {
        try InteractivePrivacy.shared.requireAccess()
        guard let id = UUID(uuidString: identifier),
              let key = try probeKey(SyntheticCapture.queueKey) else { throw PhaseZeroError.missingKey }
        let directory = try SyntheticCapture.queueDirectory()
        let original = directory.appendingPathComponent(id.uuidString)
        let source = original.appendingPathExtension((dismissed ? CaptureInboxState.pending : .dismissed).rawValue)
        let destination = original.appendingPathExtension((dismissed ? CaptureInboxState.dismissed : .pending).rawValue)
        if FileManager.default.fileExists(atPath: source.path) {
            _ = try readCapture(source, key: key)
            try FileManager.default.moveItem(at: source, to: destination)
        } else {
            _ = try readCapture(destination, key: key)
        }
        return try list()
    }
}

func readCapture(_ file: URL, key: Data, verifyTamper: Bool = false) throws -> SyntheticCapture {
    let attributes = try FileManager.default.attributesOfItem(atPath: file.path)
    guard attributes[.type] as? FileAttributeType == .typeRegular,
          attributes[.protectionKey] as? FileProtectionType == .completeUntilFirstUserAuthentication else {
        throw PhaseZeroError.filePolicy
    }
    guard let size = attributes[.size] as? NSNumber, (28...65_536).contains(size.intValue) else {
        throw PhaseZeroError.invalidSeal
    }
    let bytes = try Data(contentsOf: file)
    guard bytes.range(of: Data(SyntheticCapture.body.utf8)) == nil else {
        throw PhaseZeroError.invalidSeal
    }
    let symmetricKey = SymmetricKey(data: key)
    let box = try AES.GCM.SealedBox(combined: bytes)
    let plaintext = try AES.GCM.open(box, using: symmetricKey)
    if verifyTamper {
        var changed = bytes
        changed[changed.index(before: changed.endIndex)] ^= 1
        do {
            _ = try AES.GCM.open(AES.GCM.SealedBox(combined: changed), using: symmetricKey)
            throw PhaseZeroError.invalidSeal
        } catch CryptoKitError.authenticationFailure {
            // The file still holds the original bytes.
        }
    }
    let record = try JSONDecoder().decode(SyntheticCapture.self, from: plaintext)
    let resolvedSource = record.source ?? SyntheticCapture.source
    guard SyntheticCapture.supportedSources.contains(resolvedSource),
          file.deletingPathExtension().lastPathComponent == record.id.uuidString else {
        throw PhaseZeroError.invalidFixture
    }
    if resolvedSource == SyntheticCapture.source {
        guard record.body == SyntheticCapture.body else {
            throw PhaseZeroError.invalidFixture
        }
    }
    return record
}
