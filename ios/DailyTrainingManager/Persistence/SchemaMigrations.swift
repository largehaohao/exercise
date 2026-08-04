import Foundation
import SwiftData

/// `Exercise.uuid` was added after v1 shipped. It is a plain (non-unique)
/// attribute with a default, so SwiftData migrates the store automatically —
/// existing rows simply arrive with an empty uuid.
///
/// A `@Attribute(.unique)` uuid plus a `SchemaMigrationPlan` was tried first
/// and is a trap: the migration assigns every row the same default value, the
/// unique constraint rejects it, and the store fails to open (surfacing in the
/// app as "本地数据库不可用 / SwiftDataError 1" with all editing disabled).
enum StableIdentifierBackfill {
    /// Gives every exercise a distinct uuid. Idempotent and cheap: after the
    /// first run there is nothing to assign.
    @discardableResult
    static func run(context: ModelContext) throws -> Int {
        let exercises = try context.fetch(FetchDescriptor<Exercise>())
        var seen = Set<String>()
        var repaired = 0

        for exercise in exercises {
            if exercise.uuid.isEmpty || !seen.insert(exercise.uuid).inserted {
                exercise.uuid = UUID().uuidString
                seen.insert(exercise.uuid)
                repaired += 1
            }
        }

        if repaired > 0 { try context.save() }
        return repaired
    }
}
