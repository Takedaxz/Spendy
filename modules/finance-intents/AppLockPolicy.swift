import Foundation

struct AppLockPolicy {
    static let choices = [0, 60, 300, 900]
    static let defaultTimeout = 60

    private(set) var timeout: Int
    private(set) var unlocked = false
    private var backgroundSince: ContinuousClock.Instant?

    init(timeout: Int?) {
        self.timeout = timeout.flatMap { Self.choices.contains($0) ? $0 : nil } ?? Self.defaultTimeout
    }

    mutating func setTimeout(_ seconds: Int) -> Bool {
        guard Self.choices.contains(seconds) else { return false }
        timeout = seconds
        return true
    }

    mutating func unlock() {
        unlocked = true
        backgroundSince = nil
    }

    mutating func lock() {
        unlocked = false
        backgroundSince = nil
    }

    mutating func enterBackground(at instant: ContinuousClock.Instant) {
        guard unlocked else { return }
        if timeout == 0 {
            lock()
        } else if backgroundSince == nil {
            backgroundSince = instant
        }
    }

    mutating func becomeActive(at instant: ContinuousClock.Instant) {
        if let since = backgroundSince, since.duration(to: instant) >= .seconds(timeout) {
            lock()
        }
        backgroundSince = nil
    }
}
