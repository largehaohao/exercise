import Foundation
import SwiftData

enum TemplatesRepository {
    static func list(context: ModelContext) throws -> [WorkoutTemplate] {
        var descriptor = FetchDescriptor<WorkoutTemplate>(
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

    static func saveSessionAsTemplate(
        context: ModelContext,
        session: TrainingSession,
        name: String,
        overwrite: Bool = false
    ) throws {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let items = SessionsRepository.listItems(session: session)
            .compactMap { item -> TemplateItemSnapshot? in
                guard let exercise = item.exercise else { return nil }
                return TemplateItemSnapshot(
                    exercisePersistentID: exercise.persistentModelID.uriString,
                    nameSnapshot: item.name
                )
            }

        if overwrite, let existing = try findByName(context: context, name: trimmed) {
            existing.items = items
            existing.createdAt = .now
        } else {
            let template = WorkoutTemplate(name: trimmed, items: items)
            context.insert(template)
        }
        try context.save()
    }

    static func create(
        context: ModelContext,
        name: String,
        exercises: [Exercise]
    ) throws {
        let items = exercises.map {
            TemplateItemSnapshot(
                exercisePersistentID: $0.persistentModelID.uriString,
                nameSnapshot: $0.name
            )
        }
        context.insert(WorkoutTemplate(name: name.trimmingCharacters(in: .whitespacesAndNewlines), items: items))
        try context.save()
    }

    static func update(
        context: ModelContext,
        template: WorkoutTemplate,
        name: String,
        exercises: [Exercise]
    ) throws {
        template.name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        template.items = exercises.map {
            TemplateItemSnapshot(
                exercisePersistentID: $0.persistentModelID.uriString,
                nameSnapshot: $0.name
            )
        }
        try context.save()
    }

    static func delete(context: ModelContext, template: WorkoutTemplate) throws {
        context.delete(template)
        try context.save()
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

        let allExercises = try context.fetch(FetchDescriptor<Exercise>())
        let exerciseByURI = Dictionary(uniqueKeysWithValues: allExercises.map {
            ($0.persistentModelID.uriString, $0)
        })

        var live: [Exercise] = []
        var skippedMissing = 0
        for item in template.items {
            if let exercise = exerciseByURI[item.exercisePersistentID] {
                live.append(exercise)
            } else {
                skippedMissing += 1
            }
        }

        let result = try SessionsRepository.addExercises(context: context, session: session, exercises: live)
        let notice = skippedMissing > 0 ? "已跳过 \(skippedMissing) 个已删除动作" : nil
        return (result.added, skippedMissing, notice)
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

        let sourceItems = SessionsRepository.listItems(session: source)
        let exercises = sourceItems.compactMap(\.exercise)
        let addResult = try SessionsRepository.addExercises(context: context, session: target, exercises: exercises)

        let existingKeys = Set(
            SessionsRepository.listItems(session: target).map { item in
                item.exercise?.persistentModelID.uriString ?? "name:\(item.name)"
            }
        )
        var sortOrder = (SessionsRepository.listItems(session: target).map(\.sortOrder).max() ?? -1) + 1
        var snapshotAdded = 0

        for item in sourceItems where item.exercise == nil {
            let key = "name:\(item.name)"
            if existingKeys.contains(key) { continue }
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

        target.updatedAt = .now
        try context.save()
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
