import Foundation

/// Launch-argument hooks for the UI test runner.
///
/// XCUITest runs in a separate process and cannot reach the SwiftData
/// container, and the store survives uninstalls of the simulator app. Without
/// a reset the flows drift between runs — a template saved by one test shows up
/// in the next test's picker, a leftover session makes 今天 start non-empty.
/// `-uitest-reset` starts each run from a clean, seeded library. It is compiled
/// out of Release, so a shipped build cannot wipe its own data.
enum UITestSupport {
    static let resetArgument = "-uitest-reset"

    static var isRequested: Bool {
        #if DEBUG
        ProcessInfo.processInfo.arguments.contains(resetArgument)
        #else
        false
        #endif
    }

    @MainActor
    static func resetForUITestIfNeeded() {
        #if DEBUG
        guard isRequested else { return }
        KeychainStore.clearToken()
        LocalStore.release()
        let domain = Bundle.main.bundleIdentifier ?? "com.dailytraining.manager"
        UserDefaults.standard.removePersistentDomain(forName: domain)
        UserDefaults.standard.synchronize()
        // The SwiftData store plus its -wal/-shm sidecars live in Application
        // Support; removing the directory is the only way to clear all three.
        if let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first {
            try? FileManager.default.removeItem(at: dir)
        }
        #endif
    }
}
