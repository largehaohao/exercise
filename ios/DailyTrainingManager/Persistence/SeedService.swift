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
        // The catalog is the source of truth for whether seeding is needed.
        // Keying off a flag alone let a store that failed mid-seed keep the
        // flag with zero categories, leaving the library permanently empty
        // and every picker blank.
        let categoryCount = try context.fetchCount(FetchDescriptor<Category>())
        if categoryCount > 0 {
            let metaDescriptor = FetchDescriptor<AppMeta>(
                predicate: #Predicate { $0.key == seedFlag }
            )
            if try context.fetch(metaDescriptor).first == nil {
                context.insert(AppMeta(key: seedFlag, value: "1"))
                try context.save()
            }
            return
        }

        // No categories: (re)seed, regardless of any stale flag.
        guard let url = Bundle.main.url(forResource: "SeedCatalog", withExtension: "json") else {
            throw SeedError.catalogMissing
        }
        let data: Data
        let catalog: [SeedCategoryDTO]
        do {
            data = try Data(contentsOf: url)
            catalog = try JSONDecoder().decode([SeedCategoryDTO].self, from: data)
        } catch {
            // Previously swallowed, which is why a bad catalog looked like an
            // empty library instead of a reportable error.
            throw SeedError.catalogUnreadable(error)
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

        let metaDescriptor = FetchDescriptor<AppMeta>(
            predicate: #Predicate { $0.key == seedFlag }
        )
        if try context.fetch(metaDescriptor).first == nil {
            context.insert(AppMeta(key: seedFlag, value: "1"))
        }
        try SyncClock.set(
            context: context,
            updatedAt: Int64(Date().timeIntervalSince1970 * 1000)
        )
        try context.save()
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
