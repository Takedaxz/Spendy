import Foundation
import LocalAuthentication
import UIKit

enum InteractivePrivacyError: LocalizedError {
    case locked
    case invalidTimeout

    var errorDescription: String? {
        switch self {
        case .locked: "Unlock Spendy to continue."
        case .invalidTimeout: "Choose a valid auto-lock interval."
        }
    }
}

@MainActor
final class InteractivePrivacy: NSObject {
    static let shared = InteractivePrivacy()
    private static let timeoutPreference = "spendy.autoLockSeconds"
    private let clock = ContinuousClock()
    private let defaults = UserDefaults.standard
    private var policy: AppLockPolicy
    private var revision = 0
    private var auth: LAContext?
    private var shields: [UIView] = []
    var onChange: (([String: Int]) -> Void)?

    private override init() {
        policy = AppLockPolicy(timeout: UserDefaults.standard.object(forKey: Self.timeoutPreference) as? Int)
        super.init()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(sceneDeactivating(_:)), name: UIScene.willDeactivateNotification, object: nil)
        center.addObserver(self, selector: #selector(sceneBackgrounded(_:)), name: UIScene.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(sceneActivated(_:)), name: UIScene.didActivateNotification, object: nil)
    }

    private var active: Bool {
        UIApplication.shared.connectedScenes.contains { $0.activationState == .foregroundActive }
    }

    var state: [String: Int] {
        [
            "revision": revision,
            "unlocked": policy.unlocked ? 1 : 0,
            "timeout": policy.timeout,
            "autoAuthenticate": active && policy.canAutomaticallyAuthenticate ? 1 : 0,
        ]
    }

    private func publish() {
        revision += 1
        onChange?(state)
    }

    func requireAccess() throws {
        guard policy.unlocked, active || policy.isDisabled else { throw InteractivePrivacyError.locked }
    }

    func setTimeout(_ seconds: Int) throws {
        try requireAccess()
        guard policy.setTimeout(seconds) else { throw InteractivePrivacyError.invalidTimeout }
        defaults.set(seconds, forKey: Self.timeoutPreference)
        publish()
    }

    func lockNow() throws {
        try requireAccess()
        coverWindows()
        policy.lockManually()
        publish()
    }

    func authenticate(automatically: Bool) async -> String {
        guard active, !policy.unlocked, auth == nil else {
            return automatically ? "skipped" : "unavailable"
        }
        if automatically && !policy.canAutomaticallyAuthenticate { return "skipped" }
        policy.markAuthenticationRequested()
        publish()
        let context = LAContext()
        context.touchIDAuthenticationAllowableReuseDuration = 0
        var failure: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &failure) else {
            return failure?.code == LAError.passcodeNotSet.rawValue ? "passcodeRequired" : "unavailable"
        }
        auth = context
        defer { if auth === context { auth = nil } }
        do {
            let accepted = try await context.evaluatePolicy(
                .deviceOwnerAuthentication,
                localizedReason: "Protect your Spendy ledger."
            )
            guard auth === context else { return "cancelled" }
            guard accepted else { return "unavailable" }
            policy.unlock()
            // The system prompt can still be dismissing when authentication completes.
            if active { publish() }
            return "success"
        } catch let error as LAError {
            switch error.code {
            case .userCancel, .appCancel, .systemCancel: return "cancelled"
            case .passcodeNotSet: return "passcodeRequired"
            default: return "unavailable"
            }
        } catch {
            return "unavailable"
        }
    }

    /// The caller acknowledges the revision after the corresponding screen has rendered.
    func reveal(_ renderedRevision: Int) {
        guard active, renderedRevision == revision else { return }
        shields.forEach { $0.removeFromSuperview() }
        shields.removeAll()
    }

    @objc private func sceneDeactivating(_ notification: Notification) {
        revision += 1
        if !policy.isDisabled {
            coverWindows()
        }
    }

    @objc private func sceneBackgrounded(_ notification: Notification) {
        if !policy.isDisabled {
            coverWindows()
        }
        let pending = auth
        auth = nil
        pending?.invalidate()
        policy.enterBackground(at: clock.now)
    }

    @objc private func sceneActivated(_ notification: Notification) {
        policy.becomeActive(at: clock.now)
        publish()
    }

    private func coverWindows() {
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
            for window in scene.windows where !window.isHidden && window.windowLevel == .normal {
                if let shield = shields.first(where: { $0.superview === window }) {
                    window.bringSubviewToFront(shield)
                    continue
                }
                let shield = UIView(frame: window.bounds)
                shield.backgroundColor = .systemBackground
                shield.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                shield.accessibilityViewIsModal = true
                let title = UILabel()
                title.translatesAutoresizingMaskIntoConstraints = false
                title.text = "Spendy"
                title.textColor = .label
                title.font = .preferredFont(forTextStyle: .title1)
                shield.addSubview(title)
                NSLayoutConstraint.activate([
                    title.centerXAnchor.constraint(equalTo: shield.centerXAnchor),
                    title.centerYAnchor.constraint(equalTo: shield.centerYAnchor),
                ])
                window.addSubview(shield)
                shields.append(shield)
            }
        }
    }
}
