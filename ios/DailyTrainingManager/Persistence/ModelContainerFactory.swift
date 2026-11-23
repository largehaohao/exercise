import Foundation
import SwiftData

enum ModelContainerFactory {
    static let schema = Schema([
        Category.self,
        Exercise.self,
        TrainingSession.self,
        SessionItem.self,
        WorkoutTemplate.self,
        AppMeta.self,
    ])

    /// Builds the app container. Pass `url` to point at a specific store file —
    /// tests use it to reopen the same store across container lifetimes.
    @MainActor
    static func make(inMemory: Bool = false, url: URL? = nil) throws -> ModelContainer {
        let config: ModelConfiguration
        if let url {
            config = ModelConfiguration(schema: schema, url: url)
        } else if inMemory {
            config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
        } else if LocalStore.activeUserId != nil {
            config = ModelConfiguration(schema: schema, url: LocalStore.storeURL())
        } else {
            config = ModelConfiguration(schema: schema)
        }
        let container = try ModelContainer(for: schema, configurations: [config])

        // Seed and normalize on the context the views actually observe, so
        // SwiftUI sees the inserts instead of a detached context's changes.
        let context = container.mainContext
        try SyncClock.withSuppressed {
            try SeedService.seedIfNeeded(context: context)
            try StableIdentifierBackfill.run(context: context)
            try ExerciseLinks.repairDangling(in: context)
            try CategoriesNormalizer.normalize(context: context)
        }
        return container
    }
}
