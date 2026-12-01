import Foundation
import Observation
import SwiftUI

enum AppThemeMode: String, CaseIterable {
    case dark
    case light

    var colorScheme: ColorScheme {
        self == .dark ? .dark : .light
    }

    var toggleLabel: String {
        self == .dark ? "浅色" : "暗色"
    }

    var toggleIcon: String {
        self == .dark ? "sun.max" : "moon"
    }

    var toggled: AppThemeMode {
        self == .dark ? .light : .dark
    }
}

@Observable
final class AppState {
    static let shared = AppState()
    private static let themeDefaultsKey = "daily-training-theme"

    var dbError: String?
    var storeGeneration = 0
    var syncStatus: AutoSyncStatus = AuthService.isLoggedIn ? .idle : .offline
    var themeMode: AppThemeMode = {
        let raw = UserDefaults.standard.string(forKey: "daily-training-theme")
        return raw.flatMap(AppThemeMode.init(rawValue:)) ?? .dark
    }() {
        didSet {
            UserDefaults.standard.set(themeMode.rawValue, forKey: Self.themeDefaultsKey)
        }
    }

    var mutatingDisabled: Bool {
        dbError != nil
    }

    func toggleTheme() {
        themeMode = themeMode.toggled
    }

    func reloadStore() {
        storeGeneration += 1
    }

    func setDbError(_ message: String?) {
        dbError = message
    }

    static func dbUnavailableMessage(_ error: Error) -> String {
        "本地数据库不可用：\(error.localizedDescription)。只读查看受限，修改操作已禁用。"
    }
}
