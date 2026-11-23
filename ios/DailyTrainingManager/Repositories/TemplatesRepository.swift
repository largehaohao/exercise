import Foundation
import SwiftData

enum TemplatesRepository {
    static func list(context: ModelContext) throws -> [WorkoutTemplate] {
        let descriptor = FetchDescriptor<WorkoutTemplate>(
            sortBy: [SortDescriptor(\.createdAt, order: .reverse)]
        )
        return try context.fetch(descriptor)
    }

    static func findByName(context: ModelContext, name: String) throws -> WorkoutTemplate? {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let descriptor = FetchDescriptor<WorkoutTemplate>(
            predicate: #Predicate { $0.name == trimmed },
            sortBy: [SortDescriptor(\.createdAt, order: .reverse)]
        )
        return try context.fetch(descriptor).first
    }

    static func snapshot(for exercise: Exercise, nameOverride: String? = nil) -> TemplateItemSnapshot {
        TemplateItemSnapshot(
            exerciseUUID: exercise.uuid,
            naturalKey: exercise.naturalKey,
            nameSnapshot: nameOverride ?? exercise.name
        )
    }

    /// Resolves snapshots back to live exercises, most-precise match first:
    /// stable uuid, then content-derived natural key (survives store rebuilds),
    /// then a plain name match for templates written by older builds.
    static func resolve(
        snapshots: [TemplateItemSnapshot],
        in context: ModelContext
    ) throws -> (found: [Exercise], missing: Int) {
        let all = try context.fetch(FetchDescriptor<Exercise>())
        var byUUID: [String: Exercise] = [:]
        var byNatural: [String: Exercise] = [:]
        var byName: [String: Exercise] = [:]
        for exercise in all {
            byUUID[exercise.uuid] = exercise
            byNatural[exercise.naturalKey] = exercise
            byName[normalized(exercise.name)] = exercise
        }

        var found: [Exercise] = []
        var missing = 0
        var seen = Set<PersistentIdentifier>()
        for snapshot in snapshots {
            let match = (snapshot.exerciseUUID.isEmpty ? nil : byUUID[snapshot.exerciseUUID])
                ?? (snapshot.naturalKey.isEmpty ? nil : byNatural[snapshot.naturalKey])
                ?? byName[normalized(snapshot.nameSnapshot)]
            guard let match else {
                missing += 1
                continue
            }
            if seen.insert(match.persistentModelID).inserted {
                found.append(match)
            }
        }
        return (found, missing)
    }

    private static func normalized(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    /// Identity used to decide whether a source item already lives on the
    /// target day. Stable id when both sides know the exercise, name
    /// snapshot for items whose library exercise was deleted.
    static func matchKey(exerciseUUID: String?, name: String) -> String {
        let uuid = (exerciseUUID ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return uuid.isEmpty ? "n:\(normalized(name))" : "u:\(uuid)"
    }

    static func saveSessionAsTemplate(
        context: ModelContext,
        session: TrainingSession,
        name: String,
        overwrite: Bool = false
    ) throws {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let live = ExerciseLinks.liveIDs(in: context)
        let items = SessionsRepository.listItems(session: session)
            .compactMap { item -> TemplateItemSnapshot? in
                guard let exercise = ExerciseLinks.exercise(for: item, live: live) else { return nil }
                return snapshot(for: exercise, nameOverride: item.name)
            }

        if overwrite, let existing = try findByName(context: context, name: trimmed) {
            existing.items = items
            existing.createdAt = .now
        } else {
            context.insert(WorkoutTemplate(name: trimmed, items: items))
        }
        try SyncClock.save(context: context)
    }

    static func create(
        context: ModelContext,
        name: String,
        exercises: [Exercise]
    ) throws {
        context.insert(
            WorkoutTemplate(
                name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                items: exercises.map { snapshot(for: $0) }
            )
        )
        try SyncClock.save(context: context)
    }

    static func update(
        context: ModelContext,
        template: WorkoutTemplate,
        name: String,
        exercises: [Exercise]
    ) throws {
        template.name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        template.items = exercises.map { snapshot(for: $0) }
        try SyncClock.save(context: context)
    }

    static func delete(context: ModelContext, template: WorkoutTemplate) throws {
        context.delete(template)
        try SyncClock.save(context: context)
    }

    static func applyTemplate(
        context: ModelContext,
        template: WorkoutTemplate,
        targetDate: String,
        mode: ApplyMode
    ) throws -> (added: Int, skippedMissing: Int, notice: String?) {
        let session = try SessionsRepository.getOrCreate(context: context, date: targetDate)
        if mode == .overwrite {
            try SessionsRepository.clearItems(context: context, session: session)
        }

        let resolved = try resolve(snapshots: template.items, in: context)
        let result = try SessionsRepository.addExercises(
            context: context,
            session: session,
            exercises: resolved.found
        )

        // Self-heal: rewrite the template with current stable keys so legacy
        // or partially-resolved templates stop degrading over time.
        if !resolved.found.isEmpty {
            template.items = resolved.found.map { snapshot(for: $0) }
            try SyncClock.save(context: context)
        }

        let notice = resolved.missing > 0 ? "已跳过 \(resolved.missing) 个已删除动作" : nil
        return (result.added, resolved.missing, notice)
    }

    static func copySessionToDate(
        context: ModelContext,
        sourceDate: String,
        targetDate: String,
        mode: ApplyMode
    ) throws -> Int {
        guard sourceDate != targetDate else { return 0 }

        let sourceDescriptor = FetchDescriptor<TrainingSession>(
            predicate: #Predicate { $0.date == sourceDate }
        )
        guard let source = try context.fetch(sourceDescriptor).first else { return 0 }

        let target = try SessionsRepository.getOrCreate(context: context, date: targetDate)
        if mode == .overwrite {
            try SessionsRepository.clearItems(context: context, session: target)
        }

        let live = ExerciseLinks.liveIDs(in: context)
        let sourceItems = SessionsRepository.listItems(session: source)
        let addResult = try SessionsRepository.addExercises(
            context: context,
            session: target,
            exercises: sourceItems.compactMap { ExerciseLinks.exercise(for: $0, live: live) }
        )

        // Items whose library exercise was deleted survive only as name
        // snapshots; copy those across by name so history stays intact.
        var existingNames = Set(
            SessionsRepository.listItems(session: target)
                .filter { ExerciseLinks.exercise(for: $0, live: live) == nil }
                .map { normalized($0.name) }
        )
        var sortOrder = (SessionsRepository.listItems(session: target).map(\.sortOrder).max() ?? -1) + 1
        var snapshotAdded = 0

        for item in sourceItems where ExerciseLinks.exercise(for: item, live: live) == nil {
            guard existingNames.insert(normalized(item.name)).inserted else { continue }
            let copy = SessionItem(
                session: target,
                exercise: nil,
                name: item.name,
                categoryName: item.categoryName,
                groupLabel: item.groupLabel,
                sortOrder: sortOrder
            )
            sortOrder += 1
            snapshotAdded += 1
            context.insert(copy)
            target.items.append(copy)
        }

        if snapshotAdded > 0 {
            target.updatedAt = .now
            try SyncClock.save(context: context)
        }
        return addResult.added + snapshotAdded
    }
}

enum ApplyMode: String, CaseIterable, Identifiable {
    case append
    case overwrite

    var id: String { rawValue }

    var label: String {
        switch self {
        case .append: return "追加"
        case .overwrite: return "覆盖"
        }
    }
}
