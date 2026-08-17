import SwiftData
import XCTest
@testable import DailyTrainingManager

@MainActor
final class SyncSnapshotTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!

    override func setUpWithError() throws {
        container = try ModelContainerFactory.make(inMemory: true)
        context = ModelContext(container)
    }

    func testPlanSyncComparisons() {
        XCTAssertEqual(
            SyncService.plan(localUpdatedAt: 100, remoteUpdatedAt: 0, remoteHasData: false),
            .push(localUpdatedAt: 100)
        )
        XCTAssertEqual(
            SyncService.plan(localUpdatedAt: 0, remoteUpdatedAt: 50, remoteHasData: true),
            .pull(remoteUpdatedAt: 50)
        )
        XCTAssertEqual(
            SyncService.plan(localUpdatedAt: 100, remoteUpdatedAt: 100, remoteHasData: true),
            .noop
        )
    }

    func testExportImportRoundTripPreservesCategoryNames() throws {
        try SyncClock.set(context: context, updatedAt: 42)
        try context.save()
        let exported = try SnapshotCodec.export(context: context)
        XCTAssertFalse(exported.categories.isEmpty)

        let otherContainer = try ModelContainerFactory.make(inMemory: true)
        let other = ModelContext(otherContainer)
        try SnapshotCodec.importSnapshot(context: other, data: exported, updatedAt: 99)
        XCTAssertEqual(try SyncClock.get(context: other), 99)

        let names = try CategoriesRepository.list(context: other).map(\.name)
        let original = try CategoriesRepository.list(context: context).map(\.name)
        XCTAssertEqual(names, original)
    }

    func testImportMarksLibraryAsSnapshotSoSeedWillNotResurrectDeletes() throws {
        let exported = try SnapshotCodec.export(context: context)
        let withoutAnkle = TrainingDataDTO(
            categories: exported.categories.filter { $0.name != "脚踝" },
            exercises: exported.exercises.filter { dto in
                guard let category = exported.categories.first(where: { $0.id == dto.categoryId }) else {
                    return true
                }
                return category.name != "脚踝"
            },
            sessions: exported.sessions,
            sessionItems: exported.sessionItems,
            templates: exported.templates
        )
        try SnapshotCodec.importSnapshot(context: context, data: withoutAnkle, updatedAt: 50)
        try SeedService.seedIfNeeded(context: context)
        let names = try CategoriesRepository.list(context: context).map(\.name)
        XCTAssertFalse(names.contains("脚踝"))
    }
}
