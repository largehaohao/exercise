import Foundation

enum LocalStore {
    static let activeUserDefaultsKey = "daily-training-active-cloud-user"

    static var activeUserId: Int64? {
        get {
            let value = UserDefaults.standard.object(forKey: activeUserDefaultsKey)
            if let number = value as? Int64 { return number }
            if let number = value as? Int { return Int64(number) }
            if let number = value as? NSNumber { return number.int64Value }
            return nil
        }
        set {
            if let newValue {
                UserDefaults.standard.set(newValue, forKey: activeUserDefaultsKey)
            } else {
                UserDefaults.standard.removeObject(forKey: activeUserDefaultsKey)
            }
        }
    }

    static func storeFileName(userId: Int64? = activeUserId) -> String {
        if let userId {
            return "daily-training-u\(userId).store"
        }
        return "daily-training.store"
    }

    static func storeURL(userId: Int64? = activeUserId) -> URL {
        let dir = FileManager.default.urls(
            for: .applicationSupportDirectory,
            in: .userDomainMask
        ).first!
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent(storeFileName(userId: userId))
    }

    static func claim(userId: Int64) {
        activeUserId = userId
    }

    static func release() {
        activeUserId = nil
    }
}
