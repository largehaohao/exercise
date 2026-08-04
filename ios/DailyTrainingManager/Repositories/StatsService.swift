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
        let byDate = Dictionary(uniqueKeysWithValues: rows.map { ($0.session.date, $0.rate) })
        return (0..<days).map { index in
            let date = DateFormatting.shiftYmd(asOfDate, days: index - days + 1)
            return RecentProgressPoint(date: date, rate: byDate[date])
        }
    }
}
