import Foundation
import SwiftData

enum ExercisesRepository {
    static func listByCategory(category: Category) -> [Exercise] {
        category.exercises.sorted { $0.sortOrder < $1.sortOrder }
    }

    static func create(
        context: ModelContext,
        category: Category,
        name: String,
        groupLabel: String,
        note: String? = nil
    ) throws {
        let siblings = listByCategory(category: category)
        let maxOrder = siblings.map(\.sortOrder).max() ?? -1
        let exercise = Exercise(
            category: category,
            name: name.trimmingCharacters(in: .whitespacesAndNewlines),
            groupLabel: groupLabel.trimmingCharacters(in: .whitespacesAndNewlines),
            note: note?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
            sortOrder: maxOrder + 1
        )
        context.insert(exercise)
        try context.save()
    }

    static func update(
        context: ModelContext,
        exercise: Exercise,
        name: String? = nil,
        groupLabel: String? = nil,
        note: String? = nil
    ) throws {
        if let name { exercise.name = name.trimmingCharacters(in: .whitespacesAndNewlines) }
        if let groupLabel { exercise.groupLabel = groupLabel.trimmingCharacters(in: .whitespacesAndNewlines) }
        if let note {
            exercise.note = note.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        }
        try context.save()
    }

    static func delete(context: ModelContext, exercise: Exercise) throws {
        context.delete(exercise)
        try context.save()
    }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
