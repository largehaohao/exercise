import Foundation
import SwiftData

enum SnapshotCodec {
    static func export(context: ModelContext) throws -> TrainingDataDTO {
        let categories = try context.fetch(
            FetchDescriptor<Category>(sortBy: [SortDescriptor(\.sortOrder)])
        )
        var categoryIDs: [PersistentIdentifier: Int] = [:]
        var categoryDTOs: [CategoryDTO] = []
        for (index, category) in categories.enumerated() {
            let id = index + 1
            categoryIDs[category.persistentModelID] = id
            categoryDTOs.append(
                CategoryDTO(
                    id: id,
                    name: category.name,
                    emoji: category.emoji,
                    sortOrder: category.sortOrder
                )
            )
        }

        let exercises = try context.fetch(
            FetchDescriptor<Exercise>(sortBy: [SortDescriptor(\.sortOrder)])
        )
        var exerciseIDs: [PersistentIdentifier: Int] = [:]
        var exerciseDTOs: [ExerciseDTO] = []
        for (index, exercise) in exercises.enumerated() {
            let id = index + 1
            exerciseIDs[exercise.persistentModelID] = id
            guard let category = exercise.category,
                  let categoryId = categoryIDs[category.persistentModelID]
            else { continue }
            exerciseDTOs.append(
                ExerciseDTO(
                    id: id,
                    categoryId: categoryId,
                    name: exercise.name,
                    groupLabel: exercise.groupLabel,
                    note: exercise.note,
                    sortOrder: exercise.sortOrder
                )
            )
        }

        let sessions = try context.fetch(
            FetchDescriptor<TrainingSession>(sortBy: [SortDescriptor(\.date)])
        )
        var sessionIDs: [PersistentIdentifier: Int] = [:]
        var sessionDTOs: [SessionDTO] = []
        for (index, session) in sessions.enumerated() {
            let id = index + 1
            sessionIDs[session.persistentModelID] = id
            sessionDTOs.append(
                SessionDTO(
                    id: id,
                    date: session.date,
                    createdAt: Int64(session.createdAt.timeIntervalSince1970 * 1000),
                    updatedAt: Int64(session.updatedAt.timeIntervalSince1970 * 1000)
                )
            )
        }

        var sessionItemDTOs: [SessionItemDTO] = []
        var itemID = 1
        for session in sessions {
            guard let sessionId = sessionIDs[session.persistentModelID] else { continue }
            for item in SessionsRepository.listItems(session: session) {
                sessionItemDTOs.append(
                    SessionItemDTO(
                        id: itemID,
                        sessionId: sessionId,
                        exerciseId: item.exercise.flatMap { exerciseIDs[$0.persistentModelID] },
                        name: item.name,
                        categoryName: item.categoryName,
                        groupLabel: item.groupLabel,
                        completed: item.completed,
                        note: item.note,
                        sortOrder: item.sortOrder
                    )
                )
                itemID += 1
            }
        }

        let templates = try context.fetch(
            FetchDescriptor<WorkoutTemplate>(sortBy: [SortDescriptor(\.createdAt)])
        )
        var exerciseUUIDToID: [String: Int] = [:]
        for exercise in exercises {
            if let id = exerciseIDs[exercise.persistentModelID] {
                exerciseUUIDToID[exercise.uuid] = id
            }
        }
        var templateDTOs: [TemplateDTO] = []
        for (index, template) in templates.enumerated() {
            let items = template.items.compactMap { snap -> TemplateItemDTO? in
                let exerciseId =
                    exerciseUUIDToID[snap.exerciseUUID]
                    ?? exercises.first(where: {
                        $0.naturalKey == snap.naturalKey || $0.name == snap.nameSnapshot
                    }).flatMap { exerciseIDs[$0.persistentModelID] }
                guard let exerciseId else { return nil }
                return TemplateItemDTO(exerciseId: exerciseId, nameSnapshot: snap.nameSnapshot)
            }
            templateDTOs.append(
                TemplateDTO(
                    id: index + 1,
                    name: template.name,
                    createdAt: Int64(template.createdAt.timeIntervalSince1970 * 1000),
                    items: items
                )
            )
        }

        return TrainingDataDTO(
            categories: categoryDTOs,
            exercises: exerciseDTOs,
            sessions: sessionDTOs,
            sessionItems: sessionItemDTOs,
            templates: templateDTOs
        )
    }

    static func importSnapshot(
        context: ModelContext,
        data: TrainingDataDTO,
        updatedAt: Int64
    ) throws {
        try SyncClock.withSuppressed {
            try clearAll(context: context)

            var categoryByID: [Int: Category] = [:]
            for dto in data.categories.sorted(by: { ($0.id ?? 0) < ($1.id ?? 0) }) {
                let category = Category(
                    name: dto.name,
                    emoji: dto.emoji,
                    sortOrder: dto.sortOrder
                )
                context.insert(category)
                if let id = dto.id { categoryByID[id] = category }
            }

            var exerciseByID: [Int: Exercise] = [:]
            for dto in data.exercises.sorted(by: { ($0.id ?? 0) < ($1.id ?? 0) }) {
                let exercise = Exercise(
                    name: dto.name,
                    groupLabel: dto.groupLabel,
                    note: dto.note,
                    sortOrder: dto.sortOrder
                )
                exercise.category = categoryByID[dto.categoryId]
                context.insert(exercise)
                if let id = dto.id { exerciseByID[id] = exercise }
            }

            var sessionByID: [Int: TrainingSession] = [:]
            for dto in data.sessions.sorted(by: { ($0.id ?? 0) < ($1.id ?? 0) }) {
                let session = TrainingSession(
                    date: dto.date,
                    createdAt: Date(timeIntervalSince1970: Double(dto.createdAt) / 1000),
                    updatedAt: Date(timeIntervalSince1970: Double(dto.updatedAt) / 1000)
                )
                context.insert(session)
                if let id = dto.id { sessionByID[id] = session }
            }

            for dto in data.sessionItems.sorted(by: { ($0.id ?? 0) < ($1.id ?? 0) }) {
                guard let session = sessionByID[dto.sessionId] else { continue }
                let item = SessionItem(
                    session: session,
                    exercise: dto.exerciseId.flatMap { exerciseByID[$0] },
                    name: dto.name,
                    categoryName: dto.categoryName,
                    groupLabel: dto.groupLabel,
                    completed: dto.completed,
                    note: dto.note,
                    sortOrder: dto.sortOrder
                )
                context.insert(item)
            }

            for dto in data.templates {
                let snaps = dto.items.map { item in
                    let exercise = exerciseByID[item.exerciseId]
                    return TemplateItemSnapshot(
                        exerciseUUID: exercise?.uuid ?? "",
                        naturalKey: exercise?.naturalKey ?? "",
                        nameSnapshot: item.nameSnapshot
                    )
                }
                let template = WorkoutTemplate(
                    name: dto.name,
                    createdAt: Date(timeIntervalSince1970: Double(dto.createdAt) / 1000),
                    items: snaps
                )
                context.insert(template)
            }

            try SyncClock.set(context: context, updatedAt: updatedAt)
            upsertMeta(context: context, key: SeedService.seedFlag, value: "1")
            upsertMeta(context: context, key: SeedService.snapshotFlag, value: "1")
            try context.save()
        }
    }

    private static func clearAll(context: ModelContext) throws {
        for item in try context.fetch(FetchDescriptor<SessionItem>()) {
            context.delete(item)
        }
        for session in try context.fetch(FetchDescriptor<TrainingSession>()) {
            context.delete(session)
        }
        for template in try context.fetch(FetchDescriptor<WorkoutTemplate>()) {
            context.delete(template)
        }
        for exercise in try context.fetch(FetchDescriptor<Exercise>()) {
            context.delete(exercise)
        }
        for category in try context.fetch(FetchDescriptor<Category>()) {
            context.delete(category)
        }
    }

    private static func upsertMeta(context: ModelContext, key: String, value: String) {
        let descriptor = FetchDescriptor<AppMeta>(
            predicate: #Predicate { $0.key == key }
        )
        if let row = try? context.fetch(descriptor).first {
            row.value = value
        } else {
            context.insert(AppMeta(key: key, value: value))
        }
    }
}
