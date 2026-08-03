import Foundation
import SwiftData

enum CategoriesNormalizer {
    static func normalize(context: ModelContext) throws {
        let categories = try CategoriesRepository.list(context: context)
        var canonicalByName: [String: Category] = [:]

        for category in categories {
            let normalized = normalizeName(category.name)
            if let canonical = canonicalByName[normalized] {
                for exercise in category.exercises {
                    exercise.category = canonical
                }
                context.delete(category)
            } else {
                canonicalByName[normalized] = category
                let trimmed = category.name.trimmingCharacters(in: .whitespacesAndNewlines)
                if category.name != trimmed {
                    category.name = trimmed
                }
            }
        }

        let remaining = try CategoriesRepository.list(context: context)
        for (index, category) in remaining.enumerated() {
            category.sortOrder = index
        }

        let exercises = try context.fetch(FetchDescriptor<Exercise>())
        var canonicalExerciseByKey: [String: Exercise] = [:]
        var replacedExercises: [PersistentIdentifier: Exercise] = [:]

        for exercise in exercises {
            guard let category = exercise.category else { continue }
            let key = [
                category.persistentModelID.uriString,
                normalizeName(exercise.groupLabel),
                normalizeName(exercise.name),
            ].joined(separator: ":")

            if let canonical = canonicalExerciseByKey[key] {
                replacedExercises[exercise.persistentModelID] = canonical
                context.delete(exercise)
            } else {
                canonicalExerciseByKey[key] = exercise
            }
        }

        if !replacedExercises.isEmpty {
            let items = try context.fetch(FetchDescriptor<SessionItem>())
            for item in items {
                if let exercise = item.exercise,
                   let canonical = replacedExercises[exercise.persistentModelID] {
                    item.exercise = canonical
                }
            }

            let uriReplacements = Dictionary(
                uniqueKeysWithValues: replacedExercises.map {
                    ($0.key.uriString, $0.value.persistentModelID.uriString)
                }
            )
            let templates = try context.fetch(FetchDescriptor<WorkoutTemplate>())
            for template in templates {
                var seen = Set<String>()
                template.items = template.items.compactMap { item in
                    let exerciseId = uriReplacements[item.exercisePersistentID] ?? item.exercisePersistentID
                    if seen.contains(exerciseId) { return nil }
                    seen.insert(exerciseId)
                    if exerciseId != item.exercisePersistentID {
                        return TemplateItemSnapshot(
                            exercisePersistentID: exerciseId,
                            nameSnapshot: item.nameSnapshot
                        )
                    }
                    return item
                }
            }
        }

        try context.save()
    }

    private static func normalizeName(_ name: String) -> String {
        name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }
}
