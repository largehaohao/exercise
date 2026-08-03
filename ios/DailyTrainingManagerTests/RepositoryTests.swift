import SwiftData
import XCTest
@testable import DailyTrainingManager

@MainActor
final class RepositoryTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!

    override func setUpWithError() throws {
        container = try ModelContainerFactory.make(inMemory: true)
        context = ModelContext(container)
    }

    func testSeedCreatesCategories() throws {
        let categories = try CategoriesRepository.list(context: context)
        XCTAssertFalse(categories.isEmpty)
        XCTAssertTrue(categories.contains { $0.name == "脚踝" })
    }

    func testAddExercisesToSessionSkipsDuplicates() throws {
        let categories = try CategoriesRepository.list(context: context)
        let category = try XCTUnwrap(categories.first)
        let exercises = ExercisesRepository.listByCategory(category: category)
        let picked = Array(exercises.prefix(2))
        XCTAssertGreaterThanOrEqual(picked.count, 1)

        let session = try SessionsRepository.getOrCreate(context: context, date: "2026-08-03")
        let first = try SessionsRepository.addExercises(context: context, session: session, exercises: picked)
        XCTAssertEqual(first.added, picked.count)
        XCTAssertEqual(first.skipped, 0)

        let second = try SessionsRepository.addExercises(context: context, session: session, exercises: picked)
        XCTAssertEqual(second.added, 0)
        XCTAssertEqual(second.skipped, picked.count)
    }

    func testSessionProgressAndStats() throws {
        let categories = try CategoriesRepository.list(context: context)
        let exercises = ExercisesRepository.listByCategory(category: categories[0]).prefix(2)
        let session = try SessionsRepository.getOrCreate(context: context, date: "2026-08-01")
        _ = try SessionsRepository.addExercises(context: context, session: session, exercises: Array(exercises))

        let items = SessionsRepository.listItems(session: session)
        try SessionsRepository.setCompleted(context: context, item: items[0], completed: true)

        let rows = try StatsService.listSessionsWithProgress(context: context)
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows[0].completed, 1)
        XCTAssertEqual(rows[0].total, items.count)

        let stats = StatsService.aggregateStats(from: rows, asOfDate: "2026-08-03")
        XCTAssertEqual(stats.trainingDays, 1)
        XCTAssertEqual(stats.totalCompleted, 1)
    }

    func testSaveAndApplyTemplate() throws {
        let categories = try CategoriesRepository.list(context: context)
        let exercises = Array(ExercisesRepository.listByCategory(category: categories[0]).prefix(2))
        try TemplatesRepository.create(context: context, name: "测试模板", exercises: exercises)

        let template = try XCTUnwrap(try TemplatesRepository.findByName(context: context, name: "测试模板"))
        let result = try TemplatesRepository.applyTemplate(
            context: context,
            template: template,
            targetDate: "2026-08-02",
            mode: .append
        )
        XCTAssertEqual(result.added, exercises.count)

        let session = try SessionsRepository.getOrCreate(context: context, date: "2026-08-02")
        XCTAssertEqual(SessionsRepository.listItems(session: session).count, exercises.count)
    }
}
