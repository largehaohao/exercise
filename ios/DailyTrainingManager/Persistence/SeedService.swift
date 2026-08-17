import Foundation
import SwiftData

enum SeedService {
    static let seedFlag = "catalog-seeded"
    static let snapshotFlag = "library-from-snapshot"

    static func seedIfNeeded(context: ModelContext) throws {
        if hasMeta(context: context, key: snapshotFlag) {
            return
        }

        let categoryCount = try context.fetchCount(FetchDescriptor<Category>())
        if categoryCount > 0 {
            if !hasMeta(context: context, key: seedFlag) {
                context.insert(AppMeta(key: seedFlag, value: "1"))
                try context.save()
            }
            return
        }

        // Empty + already seeded: the user cleared the library on purpose.
        if hasMeta(context: context, key: seedFlag) {
            return
        }

        guard let url = Bundle.main.url(forResource: "SeedCatalog", withExtension: "json") else {
            throw SeedError.catalogMissing
        }
        let data: Data
        let catalog: [SeedCategoryDTO]
        do {
            data = try Data(contentsOf: url)
            catalog = try JSONDecoder().decode([SeedCategoryDTO].self, from: data)
        } catch {
            throw SeedError.catalogUnreadable(error)
        }

        try SyncClock.withSuppressed {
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

            if !hasMeta(context: context, key: seedFlag) {
                context.insert(AppMeta(key: seedFlag, value: "1"))
            }
            try context.save()
        }
    }

    private static func hasMeta(context: ModelContext, key: String) -> Bool {
        let descriptor = FetchDescriptor<AppMeta>(
            predicate: #Predicate { $0.key == key }
        )
        return (try? context.fetch(descriptor).first) != nil
    }
}

private struct SeedCategoryDTO: Decodable {
    let name: String
    let emoji: String
    let groups: [(label: String, names: [String])]

    private enum CodingKeys: String, CodingKey {
        case name, emoji, groups, groupOrder
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decode(String.self, forKey: .name)
        emoji = try c.decode(String.self, forKey: .emoji)
        let rawGroups = try c.decode([String: [String]].self, forKey: .groups)
        let order = try c.decodeIfPresent([String].self, forKey: .groupOrder)
            ?? rawGroups.keys.sorted()
        var ordered = order.compactMap { label -> (String, [String])? in
            guard let names = rawGroups[label] else { return nil }
            return (label, names)
        }
        let listed = Set(order)
        for label in rawGroups.keys.sorted() where !listed.contains(label) {
            ordered.append((label, rawGroups[label] ?? []))
        }
        groups = ordered
    }
}

enum SeedError: LocalizedError {
    case catalogMissing
    case catalogUnreadable(Error)

    var errorDescription: String? {
        switch self {
        case .catalogMissing:
            return "动作库资源缺失（SeedCatalog.json 未打包）"
        case .catalogUnreadable(let error):
            return "动作库资源无法读取：\(error.localizedDescription)"
        }
    }
}
