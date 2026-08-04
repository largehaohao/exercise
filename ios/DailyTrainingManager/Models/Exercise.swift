import Foundation
import SwiftData

@Model
final class Exercise {
    /// Stable, app-owned identity. Unlike `persistentModelID`, this survives
    /// store rebuilds and is safe to persist inside templates.
    ///
    /// Deliberately NOT `@Attribute(.unique)`: adding a unique constraint to an
    /// existing entity makes migration give every row the same default value,
    /// which the constraint then rejects — the store fails to open entirely.
    /// The value is generated, never user-entered, so collisions are not a
    /// practical concern; `ensureStableIdentifiers` repairs any that slip in.
    var uuid: String = ""
    var category: Category?
    var name: String
    var groupLabel: String
    var note: String?
    var sortOrder: Int

    init(
        uuid: String = UUID().uuidString,
        category: Category? = nil,
        name: String,
        groupLabel: String,
        note: String? = nil,
        sortOrder: Int = 0
    ) {
        self.uuid = uuid
        self.category = category
        self.name = name
        self.groupLabel = groupLabel
        self.note = note
        self.sortOrder = sortOrder
    }

    /// Content-derived key that a reseeded catalog reproduces identically.
    /// Used to re-link templates when `uuid` no longer resolves.
    var naturalKey: String {
        Exercise.naturalKey(
            categoryName: category?.name,
            groupLabel: groupLabel,
            name: name
        )
    }

    static func naturalKey(categoryName: String?, groupLabel: String, name: String) -> String {
        func norm(_ s: String) -> String {
            s.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        }
        return [norm(categoryName ?? ""), norm(groupLabel), norm(name)].joined(separator: "\u{1F}")
    }
}
