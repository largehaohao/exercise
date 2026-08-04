import SwiftData
import XCTest
@testable import DailyTrainingManager

/// Templates reference exercises by a persisted identifier. These tests reopen
/// the same on-disk store with a fresh ModelContainer, which is where an
/// unstable identifier encoding shows up as silently-empty templates.
@MainActor
final class TemplatePersistenceTests: XCTestCase {
    private var storeURL: URL!

    override func setUpWithError() throws {
        storeURL = URL.temporaryDirectory.appending(path: "tpl-\(UUID().uuidString).store")
    }

    override func tearDownWithError() throws {
        for suffix in ["", "-shm", "-wal"] {
            try? FileManager.default.removeItem(
                at: URL(filePath: storeURL.path() + suffix)
            )
        }
    }

    func testTemplateSurvivesContainerRestart() throws {
        var savedNames: [String] = []

        // First launch: create a template from real seeded exercises.
        do {
            let container = try ModelContainerFactory.make(url: storeURL)
            let context = container.mainContext
            let categories = try CategoriesRepository.list(context: context)
            let exercises = Array(
                ExercisesRepository.listByCategory(category: try XCTUnwrap(categories.first)).prefix(3)
            )
            XCTAssertGreaterThanOrEqual(exercises.count, 2)
            savedNames = exercises.map(\.name)

            try TemplatesRepository.create(context: context, name: "重启模板", exercises: exercises)
            try context.save()
        }

        // Second launch: a brand new container over the same store file.
        let container = try ModelContainerFactory.make(url: storeURL)
        let context = container.mainContext

        let template = try XCTUnwrap(
            try TemplatesRepository.findByName(context: context, name: "重启模板")
        )
        XCTAssertEqual(template.items.count, savedNames.count)

        let result = try TemplatesRepository.applyTemplate(
            context: context,
            template: template,
            targetDate: "2026-08-05",
            mode: .append
        )

        XCTAssertEqual(
            result.skippedMissing, 0,
            "Template lost its exercise references across a container restart"
        )
        XCTAssertEqual(result.added, savedNames.count)

        let session = try SessionsRepository.getOrCreate(context: context, date: "2026-08-05")
        let items = SessionsRepository.listItems(session: session)
        XCTAssertEqual(Set(items.map(\.name)), Set(savedNames))
    }

    /// A template must still resolve when the underlying store is rebuilt —
    /// what happens on reinstall, device restore, or a store migration. The
    /// exercises are recreated by the seeder with identical names, so a
    /// name/identity-stable reference resolves while a row-pointer does not.
    func testTemplateSurvivesStoreRebuild() throws {
        let storeA = URL.temporaryDirectory.appending(path: "rebuild-a-\(UUID().uuidString).store")
        let storeB = URL.temporaryDirectory.appending(path: "rebuild-b-\(UUID().uuidString).store")
        defer {
            for url in [storeA, storeB] {
                for suffix in ["", "-shm", "-wal"] {
                    try? FileManager.default.removeItem(at: URL(filePath: url.path() + suffix))
                }
            }
        }

        var savedNames: [String] = []
        var exportedItems: [TemplateItemSnapshot] = []
        do {
            let container = try ModelContainerFactory.make(url: storeA)
            let context = container.mainContext
            let categories = try CategoriesRepository.list(context: context)
            let exercises = Array(
                ExercisesRepository.listByCategory(category: try XCTUnwrap(categories.first)).prefix(3)
            )
            savedNames = exercises.map(\.name)
            try TemplatesRepository.create(context: context, name: "重建模板", exercises: exercises)
            try context.save()
            exportedItems = try XCTUnwrap(
                try TemplatesRepository.findByName(context: context, name: "重建模板")
            ).items
        }

        // Fresh store: same seeded catalog, brand new rows.
        let container = try ModelContainerFactory.make(url: storeB)
        let context = container.mainContext
        let rebuilt = WorkoutTemplate(name: "重建模板")
        rebuilt.items = exportedItems
        context.insert(rebuilt)
        try context.save()

        let result = try TemplatesRepository.applyTemplate(
            context: context,
            template: rebuilt,
            targetDate: "2026-08-06",
            mode: .append
        )

        XCTAssertEqual(
            result.skippedMissing, 0,
            "Template references did not survive a store rebuild"
        )
        XCTAssertEqual(result.added, savedNames.count)
    }
}
