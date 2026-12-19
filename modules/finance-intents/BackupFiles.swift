import Foundation
import Security
import UIKit
import UniformTypeIdentifiers

enum BackupFileError: LocalizedError {
    case unavailable
    case invalidFile
    case randomness

    var errorDescription: String? {
        switch self {
        case .unavailable: "Could not open Files. Try again."
        case .invalidFile: "The file is unreadable or exceeds the supported size."
        case .randomness: "Could not generate backup randomness."
        }
    }
}

private let maximumBackupBytes = 8 * 1024 * 1024

func backupRandomness() throws -> String {
    var bytes = [UInt8](repeating: 0, count: 44)
    let result = bytes.withUnsafeMutableBytes { buffer in
        SecRandomCopyBytes(kSecRandomDefault, buffer.count, buffer.baseAddress!)
    }
    guard result == errSecSuccess else { throw BackupFileError.randomness }
    return bytes.map { String(format: "%02x", $0) }.joined()
}

func readBackupFile(_ url: URL) throws -> String {
    let scoped = url.startAccessingSecurityScopedResource()
    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
    let coordinator = NSFileCoordinator()
    var error: NSError?
    var content: Result<String, Error>?
    coordinator.coordinate(readingItemAt: url, options: [], error: &error) { location in
        content = Result {
            let handle = try FileHandle(forReadingFrom: location)
            defer { try? handle.close() }
            let bytes = try handle.read(upToCount: maximumBackupBytes + 1) ?? Data()
            guard !bytes.isEmpty, bytes.count <= maximumBackupBytes,
                  let text = String(data: bytes, encoding: .utf8) else { throw BackupFileError.invalidFile }
            return text
        }
    }
    if let error { throw error }
    guard let content else { throw BackupFileError.invalidFile }
    return try content.get()
}

@MainActor
final class BackupFiles: NSObject, UIDocumentPickerDelegate {
    static let shared = BackupFiles()
    private var pending: CheckedContinuation<URL?, Error>?

    func pickBackup() async throws -> URL? {
        try InteractivePrivacy.shared.requireAccess()
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.data], asCopy: false)
        return try await choose(picker)
    }

    func save(_ content: String, csv: Bool) async throws -> Bool {
        try InteractivePrivacy.shared.requireAccess()
        guard pending == nil else { throw BackupFileError.unavailable }
        guard let bytes = content.data(using: .utf8), bytes.count <= maximumBackupBytes else {
            throw BackupFileError.invalidFile
        }
        let directory = try probeDirectory("ExportStaging", protection: .complete)
        let archiveName = "Spendy Ledger.spendybackup"
        let csvName = "Spendy Transactions.csv"
        for name in [archiveName, csvName] {
            let previous = directory.appendingPathComponent(name)
            if FileManager.default.fileExists(atPath: previous.path) {
                try FileManager.default.removeItem(at: previous)
            }
        }
        let file = directory.appendingPathComponent(csv ? csvName : archiveName)
        defer { try? FileManager.default.removeItem(at: file) }
        try bytes.write(to: file, options: [.atomic, .completeFileProtection])
        let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        return try await choose(picker) != nil
    }

    private func choose(_ picker: UIDocumentPickerViewController) async throws -> URL? {
        guard pending == nil,
              let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              var controller = scene.keyWindow?.rootViewController else { throw BackupFileError.unavailable }
        while let next = controller.presentedViewController { controller = next }
        guard !controller.isBeingDismissed else { throw BackupFileError.unavailable }
        picker.delegate = self
        picker.allowsMultipleSelection = false
        return try await withCheckedThrowingContinuation { continuation in
            pending = continuation
            controller.present(picker, animated: true)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(urls.first)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(nil)
    }

    private func finish(_ url: URL?) {
        let continuation = pending
        pending = nil
        continuation?.resume(returning: url)
    }
}
