import Foundation
import SwiftData

@Model
final class Exercise {
    var category: Category?
    var name: String
    var groupLabel: String
    var note: String?
    var sortOrder: Int

    init(
        category: Category? = nil,
        name: String,
        groupLabel: String,
        note: String? = nil,
        sortOrder: Int = 0
    ) {
        self.category = category
        self.name = name
        self.groupLabel = groupLabel
        self.note = note
        self.sortOrder = sortOrder
    }
}
