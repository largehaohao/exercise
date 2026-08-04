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

    /// Reproduces the device symptom: a store carrying the "already seeded"
    /// flag but no categories (e.g. a first launch that failed partway) left
    /// the library permanently empty, so every picker sheet rendered blank.
    func testReseedsWhenFlagIsSetButCatalogIsEmpty() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext

        // Wipe the catalog but keep the seeded flag, as the broken store had.
        for exercise in try context.fetch(FetchDescriptor<Exercise>()) {
            context.delete(exercise)
        }
        for category in try CategoriesRepository.list(context: context) {
            context.delete(category)
        }
        try context.save()
        XCTAssertTrue(try CategoriesRepository.list(context: context).isEmpty)
        XCTAssertFalse(
            try context.fetch(FetchDescriptor<AppMeta>()).isEmpty,
            "precondition: seeded flag should still be present"
        )

        try SeedService.seedIfNeeded(context: context)

        let categories = try CategoriesRepository.list(context: context)
        XCTAssertEqual(categories.count, 8, "library was not repaired")
        XCTAssertTrue(categories.contains { $0.name == "脚踝" })
        XCTAssertGreaterThan(try context.fetch(FetchDescriptor<Exercise>()).count, 50)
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
