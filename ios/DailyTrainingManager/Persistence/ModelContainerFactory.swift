import Foundation
import SwiftData

enum ModelContainerFactory {
    static func make(inMemory: Bool = false) throws -> ModelContainer {
        let schema = Schema([
            Category.self,
            Exercise.self,
            TrainingSession.self,
            SessionItem.self,
            WorkoutTemplate.self,
            AppMeta.self,
        ])
        let config = ModelConfiguration(isStoredInMemoryOnly: inMemory)
        let container = try ModelContainer(for: schema, configurations: [config])
        let context = ModelContext(container)
        try SeedService.seedIfNeeded(context: context)
        if !inMemory {
            try CategoriesNormalizer.normalize(context: context)
        }
        return container
    }
}
