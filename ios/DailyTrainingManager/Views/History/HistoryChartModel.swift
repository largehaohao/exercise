import Foundation

/// What one bar of the recent-progress chart means. The view draws four
/// distinct marks and the legend names four entries, so the state is computed
/// in one place instead of being re-derived by each drawing branch — a legend
/// key that no bar ever draws reads as a missing session.
enum HistoryBarKind: Equatable {
    /// No plan at all. Hatched track, never a 0% completion.
    case unscheduled
    /// Items recorded, none completed. Warm track.
    case recordedNoCompletion
    /// Items recorded, all completed. Full teal.
    case finished
    /// Items recorded, some completed. Grey track + teal fill.
    case partial
}

struct HistoryBar: Identifiable, Equatable {
    let date: String
    let planned: Int
    let completed: Int

    var id: String { date }

    var kind: HistoryBarKind {
        if planned == 0 { return .unscheduled }
        if completed == 0 { return .recordedNoCompletion }
        if completed >= planned { return .finished }
        return .partial
    }

    /// Bar height carries the plan; the fill inside it carries the completion.
    var showsTrack: Bool { kind != .unscheduled && kind != .finished }
    var showsFill: Bool { kind == .partial }
}

enum HistoryChart {
    static func bars(from points: [RecentProgressPoint]) -> [HistoryBar] {
        points.map { HistoryBar(date: $0.date, planned: $0.planned, completed: $0.completed) }
    }

    /// Tallest plan in the window, floored at 1 so an all-empty week scales to
    /// zero-height bars instead of dividing by zero.
    static func maxPlanned(_ bars: [HistoryBar]) -> Int {
        max(bars.map(\.planned).max() ?? 0, 1)
    }

    /// Bar height for an item count, with a visible floor so a single-item day
    /// is not drawn as a hairline.
    static func height(for items: Int, in available: CGFloat, maxPlanned: Int) -> CGFloat {
        guard items > 0 else { return 0 }
        return max(6, available * CGFloat(items) / CGFloat(max(maxPlanned, 1)))
    }

    static func legendEntries() -> [String] {
        ["已完成", "已安排 · 未完成", "已记录 · 0%", "未安排训练"]
    }

    /// Every legend entry has to be drawable by some bar. Used by the tests.
    static func renderedKinds(_ bars: [HistoryBar]) -> Set<HistoryBarKind> {
        Set(bars.map(\.kind))
    }
}
