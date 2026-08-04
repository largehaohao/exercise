import SwiftData
import XCTest
@testable import DailyTrainingManager

/// `Exercise.uuid` / `naturalKey` replaced a helper that stringified
/// `PersistentIdentifier`. That old value embedded a store-scoped Core Data
/// URI (`x-coredata://<STORE-UUID>/Exercise/p21`) wrapped in debug text, so it
/// broke whenever the store was rebuilt. These tests pin the new guarantees.
@MainActor
final class IdentifierStabilityTests: XCTestCase {
    func testUUIDIsStableAcrossContainerRestart() throws {
        let store = URL.temporaryDirectory.appending(path: "ident-\(UUID().uuidString).store")
        defer {
            for suffix in ["", "-shm", "-wal"] {
                try? FileManager.default.removeItem(at: URL(filePath: store.path() + suffix))
            }
        }

        func firstThreeUUIDs(url: URL) throws -> [String] {
            let container = try ModelContainerFactory.make(url: url)
            let context = container.mainContext
            let categories = try CategoriesRepository.list(context: context)
            return ExercisesRepository
                .listByCategory(category: try XCTUnwrap(categories.first))
                .prefix(3)
                .map(\.uuid)
        }

        let first = try firstThreeUUIDs(url: store)
        let second = try firstThreeUUIDs(url: store)
        XCTAssertFalse(first.isEmpty)
        XCTAssertEqual(first, second, "uuid changed across a container restart")
    }

    /// The natural key is what re-links templates after a store rebuild, so it
    /// must be reproducible from a freshly seeded catalog.
    func testNaturalKeyIsReproducibleAcrossSeparateStores() throws {
        func firstThreeNaturalKeys() throws -> [String] {
            let container = try ModelContainerFactory.make(inMemory: true)
            let context = container.mainContext
            let categories = try CategoriesRepository.list(context: context)
            return ExercisesRepository
                .listByCategory(category: try XCTUnwrap(categories.first))
                .prefix(3)
                .map(\.naturalKey)
        }

        let a = try firstThreeNaturalKeys()
        let b = try firstThreeNaturalKeys()
        XCTAssertFalse(a.isEmpty)
        XCTAssertEqual(a, b, "naturalKey is not reproducible for identical catalog content")
    }

    func testNaturalKeyNormalizesWhitespaceAndCase() {
        XCTAssertEqual(
            Exercise.naturalKey(categoryName: " 脚踝 ", groupLabel: "放松", name: " Short Foot "),
            Exercise.naturalKey(categoryName: "脚踝", groupLabel: "放松", name: "short foot")
        )
    }

    func testUUIDsAreUniquePerExercise() throws {
        let container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        let all = try context.fetch(FetchDescriptor<Exercise>())
        XCTAssertGreaterThan(all.count, 10)
        XCTAssertEqual(Set(all.map(\.uuid)).count, all.count, "duplicate exercise uuids")
    }
}
