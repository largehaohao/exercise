import SwiftData
import XCTest
@testable import DailyTrainingManager

/// Adding `Exercise.uuid` must not break an existing store. A regression here
/// is what the running app showed as "本地数据库不可用 (SwiftDataError 1)" with
/// every editing control disabled — and unit tests using in-memory stores did
/// not catch it, so these exercise a real file-backed store.
@MainActor
final class MigrationTests: XCTestCase {
    private var storeURL: URL!

    override func setUpWithError() throws {
        storeURL = URL.temporaryDirectory.appending(path: "mig-\(UUID().uuidString).store")
    }

    override func tearDownWithError() throws {
        for suffix in ["", "-shm", "-wal"] {
            try? FileManager.default.removeItem(at: URL(filePath: storeURL.path() + suffix))
        }
    }

    func testExistingStoreOpensAndKeepsItsData() throws {
        var seededNames: [String] = []
        do {
            let container = try ModelContainerFactory.make(url: storeURL)
            let context = container.mainContext
            let category = try XCTUnwrap(try CategoriesRepository.list(context: context).first)
            let picked = Array(ExercisesRepository.listByCategory(category: category).prefix(3))
            seededNames = picked.map(\.name)

            let session = try SessionsRepository.getOrCreate(context: context, date: "2026-10-01")
            _ = try SessionsRepository.addExercises(
                context: context, session: session, exercises: picked
            )
            try context.save()
        }

        // Reopening must succeed rather than throw.
        let container = try ModelContainerFactory.make(url: storeURL)
        let context = container.mainContext
        let session = try SessionsRepository.getOrCreate(context: context, date: "2026-10-01")
        XCTAssertEqual(
            Set(SessionsRepository.listItems(session: session).map(\.name)),
            Set(seededNames),
            "session data did not survive reopening the store"
        )
    }

    /// Rows written before `uuid` existed arrive with an empty value; the
    /// backfill must give each a distinct identifier.
    func testBackfillRepairsEmptyAndDuplicateUUIDs() throws {
        let container = try ModelContainerFactory.make(url: storeURL)
        let context = container.mainContext
        let category = try XCTUnwrap(try CategoriesRepository.list(context: context).first)

        // Simulate legacy rows: blank uuids plus a duplicate.
        let exercises = Array(ExercisesRepository.listByCategory(category: category).prefix(3))
        XCTAssertGreaterThanOrEqual(exercises.count, 3)
        exercises[0].uuid = ""
        exercises[1].uuid = ""
        exercises[2].uuid = exercises[2].uuid // unchanged
        let collision = exercises[2].uuid
        exercises[1].uuid = collision
        try context.save()

        let repaired = try StableIdentifierBackfill.run(context: context)
        XCTAssertGreaterThan(repaired, 0)

        let all = try context.fetch(FetchDescriptor<Exercise>())
        XCTAssertFalse(all.contains { $0.uuid.isEmpty }, "backfill left an empty uuid")
        XCTAssertEqual(Set(all.map(\.uuid)).count, all.count, "backfill left duplicate uuids")
    }

    func testBackfillIsIdempotent() throws {
        let container = try ModelContainerFactory.make(url: storeURL)
        let context = container.mainContext
        // The factory already ran it, so a second pass should change nothing.
        XCTAssertEqual(try StableIdentifierBackfill.run(context: context), 0)
    }

    func testFreshStoreSeedsWithNonEmptyUUIDs() throws {
        let container = try ModelContainerFactory.make(url: storeURL)
        let all = try container.mainContext.fetch(FetchDescriptor<Exercise>())
        XCTAssertGreaterThan(all.count, 10)
        XCTAssertFalse(all.contains { $0.uuid.isEmpty })
        XCTAssertEqual(Set(all.map(\.uuid)).count, all.count)
    }
}
