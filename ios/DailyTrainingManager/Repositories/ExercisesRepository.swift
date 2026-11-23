import Foundation
import SwiftData

enum ExercisesRepository {
    static func listByCategory(category: Category) -> [Exercise] {
        category.exercises.sorted { $0.sortOrder < $1.sortOrder }
    }

    /// Fetches straight from the store rather than through
    /// `category.exercises`, whose inverse array is not yet updated for
    /// objects inserted in this context but not refetched.
    private static func siblings(
        context: ModelContext,
        category: Category
    ) throws -> [Exercise] {
        let categoryID = category.persistentModelID
        return try context.fetch(FetchDescriptor<Exercise>())
            .filter { $0.category?.persistentModelID == categoryID }
    }

    static func create(
        context: ModelContext,
        category: Category,
        name: String,
        groupLabel: String,
        note: String? = nil
    ) throws {
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedGroup = groupLabel.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty, !trimmedGroup.isEmpty else {
            throw RepositoryError.emptyName
        }

        // Reject duplicates up front rather than letting CategoriesNormalizer
        // silently merge them on the next launch.
        let existing = try siblings(context: context, category: category)
        let candidate = Exercise.naturalKey(
            categoryName: category.name,
            groupLabel: trimmedGroup,
            name: trimmedName
        )
        if existing.contains(where: { $0.naturalKey == candidate }) {
            throw RepositoryError.duplicateExercise
        }

        let maxOrder = existing.map(\.sortOrder).max() ?? -1
        let exercise = Exercise(
            category: category,
            name: trimmedName,
            groupLabel: trimmedGroup,
            note: note?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
            sortOrder: maxOrder + 1
        )
        context.insert(exercise)
        try SyncClock.save(context: context)
    }

    static func update(
        context: ModelContext,
        exercise: Exercise,
        name: String? = nil,
        groupLabel: String? = nil,
        note: String? = nil
    ) throws {
        let nextName = (name ?? exercise.name).trimmingCharacters(in: .whitespacesAndNewlines)
        let nextGroup = (groupLabel ?? exercise.groupLabel)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !nextName.isEmpty, !nextGroup.isEmpty else {
            throw RepositoryError.emptyName
        }

        if let category = exercise.category {
            let candidate = Exercise.naturalKey(
                categoryName: category.name,
                groupLabel: nextGroup,
                name: nextName
            )
            let clashes = try siblings(context: context, category: category).contains {
                $0.persistentModelID != exercise.persistentModelID && $0.naturalKey == candidate
            }
            if clashes { throw RepositoryError.duplicateExercise }
        }

        exercise.name = nextName
        exercise.groupLabel = nextGroup
        if let note {
            exercise.note = note.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        }
        try SyncClock.save(context: context)
    }

    static func delete(context: ModelContext, exercise: Exercise) throws {
        // Detach the rows that reference it first: SwiftData leaves the link
        // behind, and reading any attribute off it afterwards traps.
        try ExerciseLinks.detachReferences(to: exercise, in: context)
        context.delete(exercise)
        try SyncClock.save(context: context)
    }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
