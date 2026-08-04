import Foundation
import SwiftData

struct TemplateItemSnapshot: Codable, Hashable, Sendable {
    /// Stable `Exercise.uuid`. Empty for templates written by older builds,
    /// which persisted a store-scoped row pointer instead.
    var exerciseUUID: String
    /// Content-derived fallback so a template still resolves after the store
    /// is rebuilt and exercises are recreated as new rows.
    var naturalKey: String
    var nameSnapshot: String

    init(exerciseUUID: String, naturalKey: String, nameSnapshot: String) {
        self.exerciseUUID = exerciseUUID
        self.naturalKey = naturalKey
        self.nameSnapshot = nameSnapshot
    }

    private enum CodingKeys: String, CodingKey {
        case exerciseUUID
        case naturalKey
        case nameSnapshot
    }

    // Tolerant decode: templates written before this change lack the new keys.
    // They fall back to matching on nameSnapshot via the resolver.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        nameSnapshot = try c.decodeIfPresent(String.self, forKey: .nameSnapshot) ?? ""
        exerciseUUID = try c.decodeIfPresent(String.self, forKey: .exerciseUUID) ?? ""
        naturalKey = try c.decodeIfPresent(String.self, forKey: .naturalKey) ?? ""
    }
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
