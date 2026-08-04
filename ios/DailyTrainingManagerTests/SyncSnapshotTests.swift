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
}
