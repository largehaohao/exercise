import Foundation
import SwiftData

enum CategoriesNormalizer {
    static func normalize(context: ModelContext) throws {
        let categories = try CategoriesRepository.list(context: context)
        var canonicalByName: [String: Category] = [:]

        // Fetched directly: `category.exercises` can lag for objects inserted
        // in this context, and the cascade delete below would then take any
        // exercise the stale inverse array missed.
        let allExercises = try context.fetch(FetchDescriptor<Exercise>())
        var exercisesByCategory: [PersistentIdentifier: [Exercise]] = [:]
        for exercise in allExercises {
            guard let id = exercise.category?.persistentModelID else { continue }
            exercisesByCategory[id, default: []].append(exercise)
        }

        for category in categories {
            let normalized = normalizeName(category.name)
            if let canonical = canonicalByName[normalized] {
                for exercise in exercisesByCategory[category.persistentModelID] ?? [] {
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

        // Keyed on the exercise's natural identity (category + group + name),
        // which is exactly what the seeder reproduces on a rebuilt store.
        var replacedUUIDs: [String: Exercise] = [:]
        for exercise in exercises {
            guard exercise.category != nil else { continue }
            let key = exercise.naturalKey

            if let canonical = canonicalExerciseByKey[key] {
                replacedExercises[exercise.persistentModelID] = canonical
                replacedUUIDs[exercise.uuid] = canonical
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

            let templates = try context.fetch(FetchDescriptor<WorkoutTemplate>())
            for template in templates {
                var seen = Set<String>()
                template.items = template.items.compactMap { item in
                    let canonical = replacedUUIDs[item.exerciseUUID]
                    let resolvedUUID = canonical?.uuid ?? item.exerciseUUID
                    guard seen.insert(resolvedUUID).inserted else { return nil }
                    guard let canonical else { return item }
                    return TemplatesRepository.snapshot(
                        for: canonical,
                        nameOverride: item.nameSnapshot
                    )
                }
            }
        }

        try context.save()
    }

    private static func normalizeName(_ name: String) -> String {
        name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }
}
