import SwiftData
import XCTest
@testable import DailyTrainingManager

/// Seeded ordering must be deterministic and match the catalog file, otherwise
/// sortOrder (and therefore the on-screen order) varies per install.
@MainActor
final class SeedOrderingTests: XCTestCase {
    /// Group labels for 脚踝, in the order they appear in SeedCatalog.json.
    private let expectedAnkleGroups = ["放松", "拉伸", "肌力训练", "足部活动度", "脚趾"]

    private func ankleGroupOrder() throws -> [String] {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        let categories = try CategoriesRepository.list(context: context)
        let ankle = try XCTUnwrap(categories.first { $0.name == "脚踝" })
        let exercises = ExercisesRepository.listByCategory(category: ankle)

        var seen: [String] = []
        for exercise in exercises where !seen.contains(exercise.groupLabel) {
            seen.append(exercise.groupLabel)
        }
        return seen
    }

    func testGroupOrderMatchesCatalogFile() throws {
        XCTAssertEqual(try ankleGroupOrder(), expectedAnkleGroups)
    }

    func testGroupOrderIsStableAcrossSeeds() throws {
        let first = try ankleGroupOrder()
        for _ in 0..<4 {
            XCTAssertEqual(try ankleGroupOrder(), first, "seed ordering is not deterministic")
        }
    }

    /// An empty flagged library is a deliberate wipe, not a broken seed.
    func testDoesNotReseedAfterTheUserClearsTheLibrary() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext

        for exercise in try context.fetch(FetchDescriptor<Exercise>()) {
            context.delete(exercise)
        }
        for category in try CategoriesRepository.list(context: context) {
            context.delete(category)
        }
        try context.save()
        XCTAssertTrue(try CategoriesRepository.list(context: context).isEmpty)

        try SeedService.seedIfNeeded(context: context)

        XCTAssertTrue(
            try CategoriesRepository.list(context: context).isEmpty,
            "wiped library must not grow back"
        )
        XCTAssertEqual(try context.fetch(FetchDescriptor<Exercise>()).count, 0)
    }

    func testSeedingDoesNotAdvanceTheSyncClock() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        XCTAssertEqual(try SyncClock.get(context: context), 0)
    }

    /// TodayView.reload() calls getOrCreate on appear. Bumping the clock for
    /// that empty placeholder makes a freshly signed-in device look newer
    /// than the cloud and push a seed catalog over the other client's data.
    func testOpeningTodayDoesNotAdvanceTheSyncClock() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        _ = try SessionsRepository.getOrCreate(context: context, date: "2026-08-17")
        XCTAssertEqual(try SyncClock.get(context: context), 0)
        XCTAssertEqual(
            SyncService.plan(
                localUpdatedAt: try SyncClock.get(context: context),
                remoteUpdatedAt: 1_000,
                remoteHasData: true
            ),
            .pull(remoteUpdatedAt: 1_000)
        )
    }

    func testAddingExercisesAdvancesTheSyncClock() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        let session = try SessionsRepository.getOrCreate(context: context, date: "2026-08-17")
        XCTAssertEqual(try SyncClock.get(context: context), 0)
        let category = try XCTUnwrap(try CategoriesRepository.list(context: context).first)
        let exercise = try XCTUnwrap(ExercisesRepository.listByCategory(category: category).first)
        _ = try SessionsRepository.addExercises(
            context: context,
            session: session,
            exercises: [exercise]
        )
        XCTAssertGreaterThan(try SyncClock.get(context: context), 0)
    }

    func testSeedingIsIdempotentOnAHealthyStore() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        let before = try context.fetch(FetchDescriptor<Exercise>()).count
        try SeedService.seedIfNeeded(context: context)
        try SeedService.seedIfNeeded(context: context)
        XCTAssertEqual(try context.fetch(FetchDescriptor<Exercise>()).count, before)
        XCTAssertEqual(try CategoriesRepository.list(context: context).count, 8)
    }

    func testCategoryOrderMatchesCatalogFile() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        let names = try CategoriesRepository.list(context: context).map(\.name)
        XCTAssertEqual(names.first, "脚踝")
        XCTAssertEqual(names.count, 8)
    }
}
