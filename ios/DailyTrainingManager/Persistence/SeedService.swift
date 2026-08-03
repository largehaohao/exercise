import Foundation
import SwiftData

private struct SeedCategoryDTO: Decodable {
    let name: String
    let emoji: String
    let groups: [String: [String]]
}

enum SeedService {
    private static let seedFlag = "catalog-seeded"

    static func seedIfNeeded(context: ModelContext) throws {
        let metaDescriptor = FetchDescriptor<AppMeta>(
            predicate: #Predicate { $0.key == seedFlag }
        )
        if try context.fetch(metaDescriptor).first != nil { return }

        let categoryCount = try context.fetchCount(FetchDescriptor<Category>())
        if categoryCount > 0 {
            context.insert(AppMeta(key: seedFlag, value: "1"))
            try context.save()
            return
        }

        guard let url = Bundle.main.url(forResource: "SeedCatalog", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let catalog = try? JSONDecoder().decode([SeedCategoryDTO].self, from: data) else {
            return
        }

        for (categoryIndex, cat) in catalog.enumerated() {
            let category = Category(name: cat.name, emoji: cat.emoji, sortOrder: categoryIndex)
            context.insert(category)
            var sortOrder = 0
            for (groupLabel, names) in cat.groups {
                for name in names {
                    let exercise = Exercise(
                        category: category,
                        name: name,
                        groupLabel: groupLabel,
                        sortOrder: sortOrder
                    )
                    sortOrder += 1
                    context.insert(exercise)
                }
            }
        }

        context.insert(AppMeta(key: seedFlag, value: "1"))
        try context.save()
    }
}
