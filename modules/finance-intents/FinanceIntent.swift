import AppIntents
import CryptoKit
import Foundation
import Security

enum PhaseZeroError: String, LocalizedError {
    case invalidFixture = "INVALID_SYNTHETIC_FIXTURE"
    case missingKey = "PROBE_KEY_MISSING"
    case keychain = "PROBE_KEY_INACCESSIBLE"
    case invalidSeal = "INVALID_QUEUE_SEAL"
    case filePolicy = "UNEXPECTED_FILE_POLICY"
    case queueWrite = "QUEUE_WRITE_FAILED"
    case notificationsDenied = "NOTIFICATION_PERMISSION_DENIED"

    var errorDescription: String? { rawValue }
}

func probeKey(_ account: String) throws -> Data? {
    let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "spendy.phase-zero",
        kSecAttrAccount as String: account,
        kSecReturnData as String: true,
        kSecMatchLimit as String: kSecMatchLimitOne
    ]
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = result as? Data, data.count == 32 else {
        throw PhaseZeroError.keychain
    }
    return data
}

func provisionProbeKey(_ account: String, in directory: URL, accessibility: CFString) throws -> Data {
    if let existing = try probeKey(account) { return existing }
    guard try FileManager.default.contentsOfDirectory(atPath: directory.path).isEmpty else {
        throw PhaseZeroError.missingKey
    }

    let key = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
    let attributes: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "spendy.phase-zero",
        kSecAttrAccount as String: account,
        kSecAttrAccessible as String: accessibility,
        kSecValueData as String: key
    ]
    let status = SecItemAdd(attributes as CFDictionary, nil)
    if status == errSecDuplicateItem, let existing = try probeKey(account) { return existing }
    guard status == errSecSuccess else { throw PhaseZeroError.keychain }
    return key
}

func probeDirectory(_ name: String, protection: FileProtectionType) throws -> URL {
    var directory = try FileManager.default.url(
        for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
    ).appendingPathComponent("SpendyPhaseZero", isDirectory: true)
        .appendingPathComponent(name, isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    try FileManager.default.setAttributes(
        [.protectionKey: protection, .posixPermissions: 0o700], ofItemAtPath: directory.path
    )
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try directory.setResourceValues(values)
    return directory
}

struct SyntheticCapture: Codable {
    static let source = "synthetic"
    static let supportedSources: Set<String> = ["synthetic", "kplus", "scb", "ktb"]
    static let title = "Spendy synthetic"
    static let body = "SYNTHETIC ฿123.45 debit"
    static let queueKey = "queue-v1"

    let id: UUID
    let source: String?
    let notificationTitle: String?
    let body: String
    let capturedAt: Date
    let suppliedReceiptTime: Date?
    let background: Bool

    static func queueDirectory() throws -> URL {
        try probeDirectory("Queue", protection: .completeUntilFirstUserAuthentication)
    }
}

struct CaptureFinancialNotification: AppIntent {
    static let title: LocalizedStringResource = "Capture Financial Notification"
    static let description = IntentDescription("Queues a K PLUS, SCB, KTB, or synthetic test notification for review in Spendy.")
    static let supportedModes: IntentModes = [.background]
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    @Parameter(title: "Source")
    var source: String

    @Parameter(title: "Notification Title")
    var notificationTitle: String?

    @Parameter(title: "Body")
    var body: String

    @Parameter(title: "Receipt Time")
    var receiptTime: Date?

    func perform() async throws -> some IntentResult & ReturnsValue<String> {
        let normalizedSource = source.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let trimmedBody = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard normalizedSource.utf8.count + trimmedBody.utf8.count + (notificationTitle?.utf8.count ?? 0) <= 32 * 1024,
              SyntheticCapture.supportedSources.contains(normalizedSource),
              !trimmedBody.isEmpty else {
            throw PhaseZeroError.invalidFixture
        }
        if normalizedSource == SyntheticCapture.source {
            guard trimmedBody == SyntheticCapture.body,
                  notificationTitle == nil || notificationTitle == SyntheticCapture.title else {
                throw PhaseZeroError.invalidFixture
            }
        }
        guard let key = try probeKey(SyntheticCapture.queueKey) else {
            throw PhaseZeroError.missingKey
        }
        let record = SyntheticCapture(
            id: UUID(),
            source: normalizedSource,
            notificationTitle: notificationTitle,
            body: trimmedBody,
            capturedAt: .now,
            suppliedReceiptTime: receiptTime,
            background: systemContext.currentMode == .background
        )
        let data = try JSONEncoder().encode(record)
        let seal = try AES.GCM.seal(data, using: SymmetricKey(data: key))
        guard let ciphertext = seal.combined else { throw PhaseZeroError.invalidSeal }
        let file = try SyntheticCapture.queueDirectory()
            .appendingPathComponent(record.id.uuidString).appendingPathExtension("capture")
        do {
            try ciphertext.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        } catch is CocoaError {
            throw PhaseZeroError.queueWrite
        }
        return .result(value: "queued \(record.id.uuidString)")
    }
}
