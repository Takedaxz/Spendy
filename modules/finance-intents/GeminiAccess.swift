import Foundation
import PhotosUI
import Security
import UIKit

enum GeminiError: LocalizedError {
    case missingKey, invalidKey, keychain, model, busy, request, response, network
    case status(Int)

    var errorDescription: String? {
        switch self {
        case .missingKey: "Add your Gemini API key first."
        case .invalidKey: "Enter a valid Gemini API key."
        case .keychain: "Could not access the Gemini key in iPhone Keychain."
        case .model: "Choose a compatible Gemini model."
        case .busy: "A Gemini request is already running."
        case .request: "The Gemini request exceeds the supported size."
        case .response: "Gemini returned an invalid or oversized response."
        case .network: "Could not reach Gemini. Check your connection and retry."
        case .status(401), .status(403): "Gemini rejected the API key or its permissions."
        case .status(404): "That Gemini model is unavailable. Refresh the model list."
        case .status(429): "Gemini rate or quota limit reached. Try again later."
        case .status(500...599): "Gemini is temporarily unavailable. Try again later."
        case .status: "Gemini rejected the request. Check the model and try again."
        }
    }
}

private final class GeminiSessionDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
        completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

@MainActor
final class GeminiAccess: NSObject, PHPickerViewControllerDelegate {
    static let shared = GeminiAccess()

    private static let modelPreference = "spendy.gemini.model"
    private let keychainQuery: [String: String] = [
        kSecClass as String: kSecClassGenericPassword as String,
        kSecAttrService as String: "spendy.gemini",
        kSecAttrAccount as String: "owner-api-key"
    ]
    private var pending: Task<String, Error>?
    private var pendingImages: CheckedContinuation<[[String: String]], Error>?
    private var backgroundTaskID: UIBackgroundTaskIdentifier = .invalid
    private let session: URLSession

    private override init() {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 90
        config.urlCache = nil
        config.httpCookieStorage = nil
        session = URLSession(configuration: config, delegate: GeminiSessionDelegate(), delegateQueue: nil)
        super.init()
    }

    private func beginBackgroundTask() {
        endBackgroundTask()
        backgroundTaskID = UIApplication.shared.beginBackgroundTask(withName: "spendy.gemini.request") { [weak self] in
            Task { @MainActor in
                self?.cancel()
                self?.endBackgroundTask()
            }
        }
    }

    private func endBackgroundTask() {
        guard backgroundTaskID != .invalid else { return }
        let taskID = backgroundTaskID
        backgroundTaskID = .invalid
        UIApplication.shared.endBackgroundTask(taskID)
    }

    private func key() throws -> String? {
        var query: [String: Any] = keychainQuery
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let bytes = result as? Data,
              let storedKey = String(data: bytes, encoding: .utf8) else { throw GeminiError.keychain }
        return storedKey
    }

    func configuration() throws -> [String: String] {
        try InteractivePrivacy.shared.requireAccess()
        return [
            "configured": try key() == nil ? "no" : "yes",
            "model": UserDefaults.standard.string(forKey: Self.modelPreference) ?? ""
        ]
    }

    func saveKey(_ value: String) throws {
        try InteractivePrivacy.shared.requireAccess()
        let candidate = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (15...256).contains(candidate.utf8.count),
              candidate.utf8.allSatisfy({ (33...126).contains($0) }) else { throw GeminiError.invalidKey }
        if try key() == candidate { return }
        var attributes: [String: Any] = keychainQuery
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        attributes[kSecValueData as String] = Data(candidate.utf8)
        let result = SecItemAdd(attributes as CFDictionary, nil)
        if result == errSecDuplicateItem {
            let change = [kSecValueData as String: Data(candidate.utf8)] as CFDictionary
            guard SecItemUpdate(keychainQuery as CFDictionary, change) == errSecSuccess else { throw GeminiError.keychain }
        } else if result != errSecSuccess {
            throw GeminiError.keychain
        }
        UserDefaults.standard.removeObject(forKey: Self.modelPreference)
    }

    func removeKey() throws {
        try InteractivePrivacy.shared.requireAccess()
        let result = SecItemDelete(keychainQuery as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { throw GeminiError.keychain }
        UserDefaults.standard.removeObject(forKey: Self.modelPreference)
    }

    func setModel(_ model: String) throws {
        try InteractivePrivacy.shared.requireAccess()
        try validateModel(model)
        guard try key() != nil else { throw GeminiError.missingKey }
        UserDefaults.standard.set(model, forKey: Self.modelPreference)
    }

    func listModels(_ token: String) async throws -> String {
        guard token.utf8.count <= 8192 else { throw GeminiError.request }
        var query = [URLQueryItem(name: "pageSize", value: "100")]
        if !token.isEmpty { query.append(URLQueryItem(name: "pageToken", value: token)) }
        return try await request(path: "/v1beta/models", query: query)
    }

    func generate(model: String, body: String) async throws -> String {
        try validateModel(model)
        guard model == UserDefaults.standard.string(forKey: Self.modelPreference) else { throw GeminiError.model }
        guard body.utf8.count <= 16_384 else { throw GeminiError.request }
        return try await request(path: "/v1beta/models/\(model):generateContent", body: Data(body.utf8))
    }

    func generateStream(
        model: String,
        body: String,
        onChunk: @escaping @Sendable (String) -> Void
    ) async throws -> String {
        try validateModel(model)
        guard model == UserDefaults.standard.string(forKey: Self.modelPreference) else { throw GeminiError.model }
        guard body.utf8.count <= 18_000_000 else { throw GeminiError.request }
        try InteractivePrivacy.shared.requireAccess()
        guard pending == nil else { throw GeminiError.busy }
        guard let apiKey = try key() else { throw GeminiError.missingKey }
        var components = URLComponents()
        components.scheme = "https"
        components.host = "generativelanguage.googleapis.com"
        components.path = "/v1beta/models/\(model):streamGenerateContent"
        components.queryItems = [URLQueryItem(name: "alt", value: "sse")]
        guard let url = components.url else { throw GeminiError.request }
        var urlRequest = URLRequest(url: url)
        urlRequest.httpMethod = "POST"
        urlRequest.setValue(apiKey, forHTTPHeaderField: "x-goog-api-key")
        urlRequest.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        urlRequest.httpBody = Data(body.utf8)
        let task = Task { [session] in
            try await Self.loadStream(urlRequest, session: session, onChunk: onChunk)
        }
        pending = task
        beginBackgroundTask()
        defer {
            pending = nil
            endBackgroundTask()
        }
        return try await task.value
    }

    func cancel() {
        pending?.cancel()
    }

    func pickImages(limit: Int = 5) async throws -> [[String: String]] {
        try InteractivePrivacy.shared.requireAccess()
        guard pendingImages == nil,
              let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              var controller = scene.keyWindow?.rootViewController else {
            throw GeminiError.request
        }
        while let next = controller.presentedViewController { controller = next }
        guard !controller.isBeingDismissed else { throw GeminiError.request }
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = max(1, min(limit, 5))
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        return try await withCheckedThrowingContinuation { continuation in
            pendingImages = continuation
            controller.present(picker, animated: true)
        }
    }

    nonisolated func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        Task { @MainActor in
            picker.dismiss(animated: true)
            guard !results.isEmpty else {
                let cont = self.pendingImages
                self.pendingImages = nil
                cont?.resume(returning: [])
                return
            }
            let group = DispatchGroup()
            var encodedSlots: [[String: String]?] = Array(repeating: nil, count: results.count)
            let lock = NSLock()
            for (index, result) in results.enumerated() {
                let provider = result.itemProvider
                guard provider.canLoadObject(ofClass: UIImage.self) else { continue }
                group.enter()
                provider.loadObject(ofClass: UIImage.self) { object, _ in
                    if let image = object as? UIImage, let encoded = Self.encodeJPEG(image) {
                        lock.lock()
                        encodedSlots[index] = ["mimeType": "image/jpeg", "data": encoded]
                        lock.unlock()
                    }
                    group.leave()
                }
            }
            group.notify(queue: .main) {
                Task { @MainActor in
                    let cont = self.pendingImages
                    self.pendingImages = nil
                    cont?.resume(returning: encodedSlots.compactMap { $0 })
                }
            }
        }
    }

    private nonisolated static func encodeJPEG(_ image: UIImage) -> String? {
        let maxSide: CGFloat = 1024
        let size = image.size
        let longest = max(size.width, size.height)
        let target: UIImage
        if longest > maxSide, longest > 0 {
            let ratio = maxSide / longest
            let newSize = CGSize(width: size.width * ratio, height: size.height * ratio)
            let renderer = UIGraphicsImageRenderer(size: newSize)
            target = renderer.image { _ in
                image.draw(in: CGRect(origin: .zero, size: newSize))
            }
        } else {
            target = image
        }
        guard let data = target.jpegData(compressionQuality: 0.65),
              data.count <= 2_500_000 else { return nil }
        return data.base64EncodedString()
    }

    private func validateModel(_ model: String) throws {
        guard model.range(of: #"^gemini-[a-z0-9][a-z0-9.-]{0,119}$"#, options: .regularExpression) != nil
        else { throw GeminiError.model }
    }

    private func request(path: String, query: [URLQueryItem]? = nil, body: Data? = nil) async throws -> String {
        try InteractivePrivacy.shared.requireAccess()
        guard pending == nil else { throw GeminiError.busy }
        guard let apiKey = try key() else { throw GeminiError.missingKey }
        var components = URLComponents()
        components.scheme = "https"
        components.host = "generativelanguage.googleapis.com"
        components.path = path
        components.queryItems = query
        guard let url = components.url else { throw GeminiError.request }
        var request = URLRequest(url: url)
        request.setValue(apiKey, forHTTPHeaderField: "x-goog-api-key")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }
        let task = Task { [session] in try await Self.load(request, session: session) }
        pending = task
        beginBackgroundTask()
        defer {
            pending = nil
            endBackgroundTask()
        }
        return try await task.value
    }

    private nonisolated static func load(_ request: URLRequest, session: URLSession) async throws -> String {
        do {
            let (bytes, response) = try await session.bytes(for: request)
            guard let http = response as? HTTPURLResponse else { throw GeminiError.response }
            guard (200...299).contains(http.statusCode) else { throw GeminiError.status(http.statusCode) }
            var data = Data()
            for try await byte in bytes {
                guard data.count < 512 * 1024 else { throw GeminiError.response }
                data.append(byte)
            }
            try Task.checkCancellation()
            guard let text = String(data: data, encoding: .utf8) else { throw GeminiError.response }
            return text
        } catch let error as GeminiError {
            throw error
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch {
            throw GeminiError.network
        }
    }

    private nonisolated static func loadStream(
        _ request: URLRequest,
        session: URLSession,
        onChunk: @escaping @Sendable (String) -> Void
    ) async throws -> String {
        do {
            let (bytes, response) = try await session.bytes(for: request)
            guard let http = response as? HTTPURLResponse else { throw GeminiError.response }
            guard (200...299).contains(http.statusCode) else { throw GeminiError.status(http.statusCode) }
            var totalBytes = 0
            var lastPayload = ""
            for try await line in bytes.lines {
                try Task.checkCancellation()
                totalBytes += line.utf8.count
                guard totalBytes < 2 * 1024 * 1024 else { throw GeminiError.response }
                guard line.hasPrefix("data:") else { continue }
                let payload = line.dropFirst(5).trimmingCharacters(in: .whitespacesAndNewlines)
                guard !payload.isEmpty, payload != "[DONE]" else { continue }
                lastPayload = payload
                onChunk(payload)
            }
            try Task.checkCancellation()
            guard !lastPayload.isEmpty else { throw GeminiError.response }
            return lastPayload
        } catch let error as GeminiError {
            throw error
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch {
            throw GeminiError.network
        }
    }
}
