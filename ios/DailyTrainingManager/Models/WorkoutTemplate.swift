import Foundation
import SwiftData

struct TemplateItemSnapshot: Codable, Hashable, Sendable {
    var exercisePersistentID: String
    var nameSnapshot: String
}

@Model
final class WorkoutTemplate {
    var name: String
    var createdAt: Date
    var itemsJSON: Data

    var items: [TemplateItemSnapshot] {
        get {
            (try? JSONDecoder().decode([TemplateItemSnapshot].self, from: itemsJSON)) ?? []
        }
        set {
            itemsJSON = (try? JSONEncoder().encode(newValue)) ?? Data()
        }
    }

    init(name: String, createdAt: Date = .now, items: [TemplateItemSnapshot] = []) {
        self.name = name
        self.createdAt = createdAt
        self.itemsJSON = (try? JSONEncoder().encode(items)) ?? Data()
    }
}
