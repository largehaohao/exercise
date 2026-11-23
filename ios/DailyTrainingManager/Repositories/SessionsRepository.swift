import Foundation
import SwiftData

struct SessionProgress {
    let completed: Int
    let total: Int

    var rate: Double {
        total == 0 ? 0 : Double(completed) / Double(total)
    }
}

enum SessionsRepository {
    static func getOrCreate(context: ModelContext, date: String) throws -> TrainingSession {
        let descriptor = FetchDescriptor<TrainingSession>(
            predicate: #Predicate { $0.date == date }
        )
        if let existing = try context.fetch(descriptor).first {
            return existing
        }
        let session = TrainingSession(date: date)
        context.insert(session)
        // Persist the placeholder without bumping syncUpdatedAt. Opening
        // Today is not a user edit; a clock bump here makes a freshly
        // signed-in device push a seed catalog over the cloud copy.
        try context.save()
        return session
    }

    static func listItems(session: TrainingSession) -> [SessionItem] {
        session.items.sorted { $0.sortOrder < $1.sortOrder }
    }

    /// Read-only lookup of a day’s items. Creating the session just to count
    /// its items would write a row for a date the user is only previewing.
    static func items(context: ModelContext, date: String) throws -> [SessionItem] {
        let descriptor = FetchDescriptor<TrainingSession>(
            predicate: #Predicate { $0.date == date }
        )
        guard let session = try context.fetch(descriptor).first else { return [] }
        return listItems(session: session)
    }

    static func progress(for session: TrainingSession) -> SessionProgress {
        let items = listItems(session: session)
        return SessionProgress(
            completed: items.filter(\.completed).count,
            total: items.count
        )
    }

    static func addExercises(
        context: ModelContext,
        session: TrainingSession,
        exercises: [Exercise]
    ) throws -> (added: Int, skipped: Int) {
        var added = 0
        var skipped = 0
        let existingIDs = Set(
            listItems(session: session)
                .compactMap { $0.exercise?.persistentModelID }
        )
        var sortOrder = (listItems(session: session).map(\.sortOrder).max() ?? -1) + 1

        for exercise in exercises {
            if existingIDs.contains(exercise.persistentModelID) {
                skipped += 1
                continue
            }
            let item = SessionItem(
                session: session,
                exercise: exercise,
                name: exercise.name,
                categoryName: exercise.category?.name ?? "未分类",
                groupLabel: exercise.groupLabel,
                sortOrder: sortOrder
            )
            sortOrder += 1
            session.items.append(item)
            context.insert(item)
            added += 1
        }
        session.updatedAt = .now
        try SyncClock.save(context: context)
        return (added, skipped)
    }

    static func setCompleted(context: ModelContext, item: SessionItem, completed: Bool) throws {
        guard isLive(item, in: context) else { return }
        item.completed = completed
        item.session?.updatedAt = .now
        try SyncClock.save(context: context)
    }

    static func setNote(context: ModelContext, item: SessionItem, note: String?) throws {
        guard isLive(item, in: context) else { return }
        item.note = note?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        item.session?.updatedAt = .now
        try SyncClock.save(context: context)
    }

    static func deleteItem(context: ModelContext, item: SessionItem) throws {
        guard isLive(item, in: context) else { return }
        item.session?.updatedAt = .now
        context.delete(item)
        try SyncClock.save(context: context)
    }

    static func deleteItems(context: ModelContext, items: [SessionItem]) throws {
        let live = items.filter { isLive($0, in: context) }
        guard let session = live.first?.session else { return }
        session.updatedAt = .now
        for item in live {
            context.delete(item)
        }
        try SyncClock.save(context: context)
    }

    static func deleteSession(context: ModelContext, session: TrainingSession) throws {
        context.delete(session)
        try SyncClock.save(context: context)
    }

    static func reorder(context: ModelContext, session: TrainingSession, items: [SessionItem]) throws {
        for (index, item) in items.enumerated() {
            item.sortOrder = index
        }
        session.updatedAt = .now
        try SyncClock.save(context: context)
    }

    static func clearItems(context: ModelContext, session: TrainingSession) throws {
        for item in session.items {
            context.delete(item)
        }
        session.updatedAt = .now
        try SyncClock.save(context: context)
    }

    /// A row whose store object is still alive. The note field keeps a debounce
    /// timer and an `onDisappear` commit alive after a swipe delete has
    /// removed the row; writing to a deleted model is at best a resurrection
    /// risk and at worst a crash, so the row-level writers drop the write.
    static func isLive(_ item: SessionItem, in context: ModelContext) -> Bool {
        (context.registeredModel(for: item.persistentModelID) as SessionItem?) != nil
    }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
