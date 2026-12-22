import Foundation

@main
struct AppLockTests {
    static func main() {
        let base = ContinuousClock().now
        var policy = AppLockPolicy(timeout: nil)
        precondition(!policy.unlocked && policy.timeout == 60)
        precondition(policy.canAutomaticallyAuthenticate)
        policy.markAuthenticationRequested()
        policy.becomeActive(at: base)
        precondition(!policy.canAutomaticallyAuthenticate)
        policy.enterBackground(at: base)
        policy.becomeActive(at: base.advanced(by: .seconds(1)))
        precondition(!policy.unlocked && policy.canAutomaticallyAuthenticate)

        policy.unlock()
        policy.enterBackground(at: base)
        policy.becomeActive(at: base.advanced(by: .seconds(59)))
        precondition(policy.unlocked && !policy.canAutomaticallyAuthenticate)

        policy.enterBackground(at: base)
        policy.enterBackground(at: base.advanced(by: .seconds(30)))
        policy.becomeActive(at: base.advanced(by: .seconds(60)))
        precondition(!policy.unlocked && policy.canAutomaticallyAuthenticate)

        precondition(policy.setTimeout(300))
        precondition(!policy.setTimeout(120) && policy.timeout == 300)
        policy.unlock()
        policy.enterBackground(at: base)
        policy.becomeActive(at: base.advanced(by: .seconds(299)))
        precondition(policy.unlocked)
        policy.enterBackground(at: base)
        policy.becomeActive(at: base.advanced(by: .seconds(300)))
        precondition(!policy.unlocked)

        precondition(policy.setTimeout(0))
        policy.unlock()
        policy.enterBackground(at: base)
        precondition(!policy.unlocked)

        policy.unlock()
        policy.lockManually()
        policy.becomeActive(at: base)
        precondition(!policy.unlocked && !policy.canAutomaticallyAuthenticate)
        policy.enterBackground(at: base)
        policy.becomeActive(at: base.advanced(by: .seconds(1)))
        precondition(!policy.unlocked && policy.canAutomaticallyAuthenticate)
        var disabled = AppLockPolicy(timeout: AppLockPolicy.disabledTimeout)
        precondition(disabled.timeout == -1 && disabled.isDisabled)
        precondition(disabled.unlocked && !disabled.canAutomaticallyAuthenticate)
        disabled.enterBackground(at: base)
        disabled.becomeActive(at: base.advanced(by: .seconds(3600)))
        precondition(disabled.unlocked && !disabled.canAutomaticallyAuthenticate)
        precondition(AppLockPolicy(timeout: -2).timeout == AppLockPolicy.defaultTimeout)
        print("App lock policy tests passed.")
    }
}
