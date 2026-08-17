import Foundation
import Observation

@Observable
final class AppState {
    static let shared = AppState()

    var dbError: String?
    var storeGeneration = 0
    var syncStatus: AutoSyncStatus = AuthService.isLoggedIn ? .idle : .offline

    var mutatingDisabled: Bool {
        dbError != nil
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
