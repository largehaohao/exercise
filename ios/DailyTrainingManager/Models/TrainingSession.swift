import Foundation
import SwiftData

@Model
final class TrainingSession {
    @Attribute(.unique) var date: String
    var createdAt: Date
    var updatedAt: Date

    @Relationship(deleteRule: .cascade, inverse: \SessionItem.session)
    var items: [SessionItem] = []

    init(date: String, createdAt: Date = .now, updatedAt: Date = .now) {
        self.date = date
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }
}
