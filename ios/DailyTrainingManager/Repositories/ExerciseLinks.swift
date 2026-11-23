import Foundation
import SwiftData

/// SwiftData keeps a session row pointed at a library exercise after that
/// exercise is deleted, and reading any attribute off the invalidated instance
/// traps with “This model instance was invalidated because its backing data
/// could no longer be found the store”. Deleting an exercise in 动作库 therefore
/// poisons every later read of the rows that referenced it — the 从库添加 picker,
/// the 复制/模板 preview, 保存为模板, day copying and the sync export.
///
/// The rows carry their own `name` / `categoryName` / `groupLabel` snapshot, so
/// the answer is to stop following the link: references are detached on delete,
/// a startup pass repairs stores written before that, and every reader resolves
/// the link through the set of exercises that are actually in the store.
///
/// Probed behaviour, relied on below:
/// * `item.exercise` on a dangling row returns the invalidated instance (not nil)
/// * `.persistentModelID` on that instance is safe to read
/// * `.name`, `.uuid`, `.naturalKey` on it trap
/// * writing `item.exercise = nil` is safe and the link stays nil
enum ExerciseLinks {
    /// Ids of the exercises currently in the library. Liveness has to be decided
    /// by identity because any attribute read on a stale instance traps —
    /// `registeredModel(for:)` answers non-nil for those instances.
    static func liveIDs(in context: ModelContext) -> Set<PersistentIdentifier> {
        guard let exercises = try? context.fetch(FetchDescriptor<Exercise>()) else { return [] }
        return Set(exercises.map(\.persistentModelID))
    }

    /// The library exercise behind a row, only while it is in the store.
    static func exercise(for item: SessionItem, live: Set<PersistentIdentifier>) -> Exercise? {
        guard let exercise = item.exercise, live.contains(exercise.persistentModelID) else { return nil }
        return exercise
    }

    static func exercise(for item: SessionItem, in context: ModelContext) -> Exercise? {
        exercise(for: item, live: liveIDs(in: context))
    }

    /// Live exercise ids of a batch of rows, for the picker's “已添加” marks.
    static func exerciseIDs(for items: [SessionItem], live: Set<PersistentIdentifier>) -> Set<PersistentIdentifier> {
        var ids = Set<PersistentIdentifier>()
        for item in items {
            guard let exercise = item.exercise, live.contains(exercise.persistentModelID) else { continue }
            ids.insert(exercise.persistentModelID)
        }
        return ids
    }

    static func exerciseIDs(for items: [SessionItem], in context: ModelContext) -> Set<PersistentIdentifier> {
        exerciseIDs(for: items, live: liveIDs(in: context))
    }

    /// Detaches the rows that reference an exercise before it is deleted, so no
    /// dangling link is created. The rows keep their snapshots and read as
    /// name-only history, which is what the copy and template paths expect.
    @discardableResult
    static func detachReferences(to exercise: Exercise, in context: ModelContext) throws -> Int {
        let target = exercise.persistentModelID
        let items = try context.fetch(FetchDescriptor<SessionItem>())
        var detached = 0
        for item in items {
            if let linked = item.exercise, linked.persistentModelID == target {
                item.exercise = nil
                detached += 1
            }
        }
        return detached
    }

    /// One pass over stores written before deletes detached their references.
    /// Runs inside the seed block, so it does not move the sync clock.
    @discardableResult
    static func repairDangling(in context: ModelContext) throws -> Int {
        let live = liveIDs(in: context)
        let items = try context.fetch(FetchDescriptor<SessionItem>())
        var repaired = 0
        for item in items {
            if let linked = item.exercise, !live.contains(linked.persistentModelID) {
                item.exercise = nil
                repaired += 1
            }
        }
        if repaired > 0 { try context.save() }
        return repaired
    }
}
