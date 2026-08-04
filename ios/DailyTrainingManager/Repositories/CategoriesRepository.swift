import Foundation
import SwiftData

enum CategoriesRepository {
    static func list(context: ModelContext) throws -> [Category] {
        let descriptor = FetchDescriptor<Category>(
            sortBy: [SortDescriptor(\.sortOrder)]
        )
        return try context.fetch(descriptor)
    }

    static func create(context: ModelContext, name: String, emoji: String? = nil) throws {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw RepositoryError.emptyName }

        let existing = try list(context: context)
        if existing.contains(where: { normalize($0.name) == normalize(trimmed) }) {
            throw RepositoryError.duplicateName
        }

        let maxOrder = existing.map(\.sortOrder).max() ?? -1
        context.insert(Category(name: trimmed, emoji: emoji, sortOrder: maxOrder + 1))
        try SyncClock.save(context: context)
    }

    static func rename(context: ModelContext, category: Category, name: String) throws {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw RepositoryError.emptyName }

        let existing = try list(context: context)
        if existing.contains(where: { $0.persistentModelID != category.persistentModelID && normalize($0.name) == normalize(trimmed) }) {
            throw RepositoryError.duplicateName
        }
        category.name = trimmed
        try SyncClock.save(context: context)
    }

    static func delete(context: ModelContext, category: Category) throws {
        context.delete(category)
        try SyncClock.save(context: context)
    }

    static func reorder(context: ModelContext, categories: [Category]) throws {
        for (index, category) in categories.enumerated() {
            category.sortOrder = index
        }
        try SyncClock.save(context: context)
    }

    private static func normalize(_ name: String) -> String {
        name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }
}

enum RepositoryError: LocalizedError {
    case emptyName
    case duplicateName
    case duplicateExercise
    case notFound

    var errorDescription: String? {
        switch self {
        case .emptyName: return "名称不能为空"
        case .duplicateName: return "已存在同名分类"
        case .duplicateExercise: return "该分组下已存在同名动作"
        case .notFound: return "未找到记录"
        }
    }
}
