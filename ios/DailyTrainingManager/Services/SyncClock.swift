import Foundation
import SwiftData

enum SyncClock {
    static let key = "syncUpdatedAt"
    static let didChange = Notification.Name("dailyTrainingLocalDataDidChange")
    private static var suppressCount = 0

    static func withSuppressed(_ body: () throws -> Void) rethrows {
        suppressCount += 1
        defer { suppressCount -= 1 }
        try body()
    }

    static func get(context: ModelContext) throws -> Int64 {
        let key = Self.key
        let descriptor = FetchDescriptor<AppMeta>(
            predicate: #Predicate { $0.key == key }
        )
        guard let row = try context.fetch(descriptor).first,
              let value = Int64(row.value)
        else { return 0 }
        return value
    }

    static func set(context: ModelContext, updatedAt: Int64) throws {
        let key = Self.key
        let descriptor = FetchDescriptor<AppMeta>(
            predicate: #Predicate { $0.key == key }
        )
        if let row = try context.fetch(descriptor).first {
            row.value = String(updatedAt)
        } else {
            context.insert(AppMeta(key: key, value: String(updatedAt)))
        }
    }

    static func touch(context: ModelContext) {
        guard suppressCount == 0 else { return }
        let key = Self.key
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        do {
            let descriptor = FetchDescriptor<AppMeta>(
                predicate: #Predicate { $0.key == key }
            )
            if let row = try context.fetch(descriptor).first {
                // Never step back: if this device's clock runs behind the
                // server's, a real edit would otherwise look older than the
                // cloud copy and be replaced by it.
                row.value = String(max(now, (Int64(row.value) ?? 0) + 1))
            } else {
                context.insert(AppMeta(key: key, value: String(now)))
            }
            NotificationCenter.default.post(name: didChange, object: nil)
        } catch {
            // Best-effort clock bump; mutation itself should still succeed.
        }
    }

    static func save(context: ModelContext) throws {
        touch(context: context)
        try context.save()
    }
}
