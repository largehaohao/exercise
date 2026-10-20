import Foundation
import SwiftData

struct SessionProgressRow: Identifiable {
    var id: String { session.date }
    let session: TrainingSession
    let completed: Int
    let total: Int

    var rate: Double {
        total == 0 ? 0 : Double(completed) / Double(total)
    }
}

struct AggregateStats {
    let avg7: Double
    let avg30: Double
    let trainingDays: Int
    let totalCompleted: Int
}

struct RecentProgressPoint: Identifiable {
    var id: String { date }
    let date: String
    let rate: Double?
    /// Items scheduled on that day. Zero means the day held no plan at all,
    /// which is not the same thing as a 0% result.
    let planned: Int
    let completed: Int

    init(date: String, rate: Double?, planned: Int = 0, completed: Int = 0) {
        self.date = date
        self.rate = rate
        self.planned = planned
        self.completed = completed
    }
}

/// A day’s own plan readout, used by the week strip and history chart.
struct DayPlan: Hashable {
    var completed: Int
    var total: Int

    var rate: Double { total > 0 ? Double(completed) / Double(total) : 0 }
}

enum StatsService {
    static func listSessionsWithProgress(context: ModelContext) throws -> [SessionProgressRow] {
        let descriptor = FetchDescriptor<TrainingSession>(
            sortBy: [SortDescriptor(\.date, order: .reverse)]
        )
        let sessions = try context.fetch(descriptor)
        return sessions.compactMap { session in
            let items = SessionsRepository.listItems(session: session)
            let total = items.count
            guard total > 0 else { return nil }
            let completed = items.filter(\.completed).count
            return SessionProgressRow(session: session, completed: completed, total: total)
        }
    }

    static func aggregateStats(from rows: [SessionProgressRow], asOfDate: String) -> AggregateStats {
        let withItems = rows.filter { $0.total > 0 }
        func inWindow(days: Int) -> [SessionProgressRow] {
            let start = DateFormatting.shiftYmd(asOfDate, days: -(days - 1))
            return withItems.filter { $0.session.date >= start && $0.session.date <= asOfDate }
        }
        func average(_ list: [SessionProgressRow]) -> Double {
            guard !list.isEmpty else { return 0 }
            return list.reduce(0.0) { $0 + $1.rate } / Double(list.count)
        }
        return AggregateStats(
            avg7: average(inWindow(days: 7)),
            avg30: average(inWindow(days: 30)),
            trainingDays: withItems.count,
            totalCompleted: withItems.reduce(0) { $0 + $1.completed }
        )
    }

    static func recentProgress(
        from rows: [SessionProgressRow],
        asOfDate: String,
        days: Int = 7
    ) -> [RecentProgressPoint] {
        let byDate = Dictionary(uniqueKeysWithValues: rows.map { ($0.session.date, $0) })
        return (0..<days).map { index in
            let date = DateFormatting.shiftYmd(asOfDate, days: index - days + 1)
            guard let row = byDate[date] else {
                return RecentProgressPoint(date: date, rate: nil)
            }
            return RecentProgressPoint(date: date, rate: row.rate, planned: row.total, completed: row.completed)
        }
    }

    /// Plan readout for a set of dates, without creating sessions for the days
    /// that have none — the week strip must not mutate data just to draw dots.
    static func planSummary(context: ModelContext, dates: [String]) throws -> [String: DayPlan] {
        let wanted = Set(dates)
        let sessions = try context.fetch(FetchDescriptor<TrainingSession>())
        return Dictionary(uniqueKeysWithValues: sessions.compactMap { session in
            guard wanted.contains(session.date) else { return nil }
            let items = SessionsRepository.listItems(session: session)
            return (session.date, DayPlan(completed: items.filter(\.completed).count, total: items.count))
        })
    }
}
