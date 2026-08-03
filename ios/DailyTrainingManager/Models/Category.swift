import Foundation
import SwiftData

@Model
final class Category {
    var name: String
    var emoji: String?
    var sortOrder: Int

    @Relationship(deleteRule: .cascade, inverse: \Exercise.category)
    var exercises: [Exercise] = []

    init(name: String, emoji: String? = nil, sortOrder: Int = 0) {
        self.name = name
        self.emoji = emoji
        self.sortOrder = sortOrder
    }
}
