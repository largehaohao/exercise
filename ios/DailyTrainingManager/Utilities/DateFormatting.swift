import Foundation
import SwiftData

enum DateFormatting {
    private static let weekdays = ["日", "一", "二", "三", "四", "五", "六"]

    static func todayYmd(from date: Date = .now) -> String {
        ymd(from: date)
    }

    static func ymd(from date: Date) -> String {
        let calendar = Calendar.current
        let y = calendar.component(.year, from: date)
        let m = calendar.component(.month, from: date)
        let d = calendar.component(.day, from: date)
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    static func shiftYmd(_ ymd: String, days: Int) -> String {
        let parts = ymd.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return ymd }
        var components = DateComponents()
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        let calendar = Calendar.current
        guard let date = calendar.date(from: components),
              let shifted = calendar.date(byAdding: .day, value: days, to: date) else {
            return ymd
        }
        return self.ymd(from: shifted)
    }

    static func formatYmdShort(_ ymd: String) -> String {
        let parts = ymd.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return ymd }
        return "\(parts[1])月\(parts[2])日"
    }

    static func formatYmdLong(_ ymd: String) -> String {
        let parts = ymd.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return ymd }
        var components = DateComponents()
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        let calendar = Calendar.current
        let weekday = calendar.date(from: components).map {
            calendar.component(.weekday, from: $0)
        } ?? 1
        let w = weekdays[(weekday - 1 + 7) % 7]
        return "\(parts[0])年\(parts[1])月\(parts[2])日 周\(w)"
    }

    static func formatYmdRelative(_ ymd: String, today: String = todayYmd()) -> String {
        if ymd == today { return "今天" }
        if ymd == shiftYmd(today, days: -1) { return "昨天" }
        if ymd == shiftYmd(today, days: -2) { return "前天" }
        return formatYmdShort(ymd)
    }

    static func date(fromYmd ymd: String) -> Date? {
        let parts = ymd.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        var components = DateComponents()
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        return Calendar.current.date(from: components)
    }
}

// NOTE: a `PersistentIdentifier.uriString` helper built on
// `String(describing:)` used to live here. It emitted debug text wrapping a
// store-scoped Core Data URI, so anything persisted with it broke whenever the
// store was rebuilt. Use `Exercise.uuid` / `Exercise.naturalKey` instead.
