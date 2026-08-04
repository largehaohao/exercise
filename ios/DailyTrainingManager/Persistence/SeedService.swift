import Foundation
import SwiftData

private struct SeedCategoryDTO: Decodable {
    let name: String
    let emoji: String
    /// Group order is meaningful (放松 → 拉伸 → 肌力训练 …), but JSON object key
    /// order is not preserved by `Decodable`. The catalog carries an explicit
    /// `groupOrder` array so seeded `sortOrder` is identical on every install.
    let groups: [(label: String, names: [String])]

    private enum CodingKeys: String, CodingKey {
        case name, emoji, groups, groupOrder
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decode(String.self, forKey: .name)
        emoji = try c.decode(String.self, forKey: .emoji)
        let rawGroups = try c.decode([String: [String]].self, forKey: .groups)
        // Fall back to a sorted order if the catalog omits groupOrder, so the
        // result is still deterministic rather than dictionary-random.
        let order = try c.decodeIfPresent([String].self, forKey: .groupOrder)
            ?? rawGroups.keys.sorted()
        var ordered = order.compactMap { label -> (String, [String])? in
            guard let names = rawGroups[label] else { return nil }
            return (label, names)
        }
        // Include any group missing from groupOrder so nothing is dropped.
        let listed = Set(order)
        for label in rawGroups.keys.sorted() where !listed.contains(label) {
            ordered.append((label, rawGroups[label] ?? []))
        }
        groups = ordered
    }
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
