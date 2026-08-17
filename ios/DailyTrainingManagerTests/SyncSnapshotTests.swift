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

    func testSecondDeviceOpeningTodayPullsRemoteSessionItems() throws {
        let web = try ModelContainerFactory.make(inMemory: true)
        let webContext = web.mainContext
        let session = try SessionsRepository.getOrCreate(context: webContext, date: "2026-08-17")
        let category = try XCTUnwrap(try CategoriesRepository.list(context: webContext).first)
        let exercise = try XCTUnwrap(ExercisesRepository.listByCategory(category: category).first)
        _ = try SessionsRepository.addExercises(
            context: webContext,
            session: session,
            exercises: [exercise]
        )
        let remoteClock = try SyncClock.get(context: webContext)
        XCTAssertGreaterThan(remoteClock, 0)
        let cloud = try SnapshotCodec.export(context: webContext)
        XCTAssertFalse(cloud.sessionItems.isEmpty)

        let ios = try ModelContainerFactory.make(inMemory: true)
        let iosContext = ios.mainContext
        _ = try SessionsRepository.getOrCreate(context: iosContext, date: "2026-08-17")
        let localClock = try SyncClock.get(context: iosContext)
        XCTAssertEqual(
            SyncService.plan(
                localUpdatedAt: localClock,
                remoteUpdatedAt: remoteClock,
                remoteHasData: true
            ),
            .pull(remoteUpdatedAt: remoteClock)
        )

        try SnapshotCodec.importSnapshot(context: iosContext, data: cloud, updatedAt: remoteClock)
        let loaded = try SessionsRepository.getOrCreate(context: iosContext, date: "2026-08-17")
        let items = SessionsRepository.listItems(session: loaded)
        XCTAssertEqual(items.count, cloud.sessionItems.count)
        XCTAssertEqual(items.first?.name, exercise.name)
    }
}
