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
                shield.backgroundColor = UIColor { traits in
                    traits.userInterfaceStyle == .dark
                        ? UIColor(red: 11/255, green: 17/255, blue: 32/255, alpha: 1)
                        : UIColor(red: 245/255, green: 247/255, blue: 251/255, alpha: 1)
                }
                shield.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                shield.accessibilityViewIsModal = true

                let logoView = UIImageView(image: Self.makeLogoImage())
                logoView.translatesAutoresizingMaskIntoConstraints = false
                logoView.layer.cornerRadius = 21
                logoView.layer.cornerCurve = .continuous
                logoView.clipsToBounds = true
                logoView.contentMode = .scaleAspectFit

                let title = UILabel()
                title.text = "Spendy"
                title.textColor = UIColor { traits in
                    traits.userInterfaceStyle == .dark
                        ? UIColor(red: 245/255, green: 247/255, blue: 251/255, alpha: 1)
                        : UIColor(red: 15/255, green: 23/255, blue: 42/255, alpha: 1)
                }
                title.font = .systemFont(ofSize: 28, weight: .bold)

                let subtitle = UILabel()
                subtitle.text = "your spending buddy"
                subtitle.textColor = UIColor { traits in
                    traits.userInterfaceStyle == .dark
                        ? UIColor(red: 148/255, green: 163/255, blue: 184/255, alpha: 1)
                        : UIColor(red: 100/255, green: 116/255, blue: 139/255, alpha: 1)
                }
                subtitle.font = .systemFont(ofSize: 14, weight: .medium)

                let textStack = UIStackView(arrangedSubviews: [title, subtitle])
                textStack.axis = .vertical
                textStack.alignment = .center
                textStack.spacing = 2

                let stack = UIStackView(arrangedSubviews: [logoView, textStack])
                stack.translatesAutoresizingMaskIntoConstraints = false
                stack.axis = .vertical
                stack.alignment = .center
                stack.spacing = 14
                shield.addSubview(stack)

                NSLayoutConstraint.activate([
                    logoView.widthAnchor.constraint(equalToConstant: 84),
                    logoView.heightAnchor.constraint(equalToConstant: 84),
                    stack.centerXAnchor.constraint(equalTo: shield.centerXAnchor),
                    stack.centerYAnchor.constraint(equalTo: shield.centerYAnchor),
                ])
                window.addSubview(shield)
                shields.append(shield)
            }
        }
    }

    private static func makeLogoImage() -> UIImage {
        let asset = UIImageAsset()
        let light = renderLogo(dark: false)
        let dark = renderLogo(dark: true)
        asset.register(light, with: UITraitCollection(userInterfaceStyle: .light))
        asset.register(dark, with: UITraitCollection(userInterfaceStyle: .dark))
        return asset.image(with: UITraitCollection.current)
    }

    private static func renderLogo(dark: Bool) -> UIImage {
        let size = CGSize(width: 1024, height: 1024)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: size, format: format)
        return renderer.image { renderCtx in
            let ctx = renderCtx.cgContext
            let bg = dark
                ? UIColor(red: 15/255, green: 23/255, blue: 42/255, alpha: 1)
                : UIColor(red: 255/255, green: 255/255, blue: 255/255, alpha: 1)
            bg.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))

            ctx.setLineCap(.round)
            ctx.setLineJoin(.round)

            let strokeW: CGFloat = 78
            let r: CGFloat = 122
            let midY: CGFloat = 512
            let topY: CGFloat = midY - r * 2
            let botY: CGFloat = midY + r * 2
            let leftX: CGFloat = 290
            let rightX: CGFloat = 734

            UIColor(red: 59/255, green: 91/255, blue: 219/255, alpha: 1).setStroke()
            ctx.setLineWidth(strokeW)

            let sPath = CGMutablePath()
            sPath.move(to: CGPoint(x: 560, y: topY))
            sPath.addLine(to: CGPoint(x: leftX + r, y: topY))
            sPath.addArc(
                center: CGPoint(x: leftX + r, y: topY + r),
                radius: r,
                startAngle: -.pi / 2,
                endAngle: .pi / 2,
                clockwise: true
            )
            sPath.addLine(to: CGPoint(x: rightX - r, y: midY))
            sPath.addArc(
                center: CGPoint(x: rightX - r, y: botY - r),
                radius: r,
                startAngle: -.pi / 2,
                endAngle: .pi / 2,
                clockwise: false
            )
            sPath.addLine(to: CGPoint(x: leftX + 2, y: botY))
            ctx.addPath(sPath)
            ctx.strokePath()

            let smileColor = dark
                ? UIColor(red: 245/255, green: 247/255, blue: 251/255, alpha: 1)
                : UIColor(red: 15/255, green: 23/255, blue: 42/255, alpha: 1)
            smileColor.setStroke()
            ctx.setLineWidth(48)
            let smile = CGMutablePath()
            smile.move(to: CGPoint(x: 344, y: 616))
            smile.addQuadCurve(to: CGPoint(x: 534, y: 616), control: CGPoint(x: 439, y: 680))
            ctx.addPath(smile)
            ctx.strokePath()

            UIColor(red: 16/255, green: 185/255, blue: 129/255, alpha: 1).setFill()
            let dotR: CGFloat = 56
            let dotCenter = CGPoint(x: 696, y: topY + 4)
            ctx.fillEllipse(in: CGRect(x: dotCenter.x - dotR, y: dotCenter.y - dotR, width: dotR * 2, height: dotR * 2))
        }
    }
}
