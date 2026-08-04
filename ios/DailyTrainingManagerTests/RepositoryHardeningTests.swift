import SwiftData
import XCTest
@testable import DailyTrainingManager

/// Covers the paths that previously had no tests: duplicate rejection,
/// the category/exercise normalizer, and session copying.
@MainActor
final class RepositoryHardeningTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!

    override func setUpWithError() throws {
        container = try ModelContainerFactory.make(inMemory: true)
        context = container.mainContext
    }

    private func firstCategory() throws -> DailyTrainingManager.Category {
        try XCTUnwrap(try CategoriesRepository.list(context: context).first)
    }

    // MARK: - Duplicate rejection

    func testCreatingDuplicateExerciseThrows() throws {
        let category = try firstCategory()
        try ExercisesRepository.create(
            context: context, category: category, name: "唯一动作", groupLabel: "放松"
        )
        XCTAssertThrowsError(
            try ExercisesRepository.create(
                context: context, category: category, name: " 唯一动作 ", groupLabel: "放松"
            ),
            "duplicate exercise (differing only by whitespace) should be rejected"
        )
    }

    func testCreatingExerciseWithEmptyNameThrows() throws {
        let category = try firstCategory()
        XCTAssertThrowsError(
            try ExercisesRepository.create(
                context: context, category: category, name: "   ", groupLabel: "放松"
            )
        )
    }

    func testRenamingExerciseOntoAnExistingOneThrows() throws {
        let category = try firstCategory()
        try ExercisesRepository.create(context: context, category: category, name: "动作A", groupLabel: "放松")
        try ExercisesRepository.create(context: context, category: category, name: "动作B", groupLabel: "放松")
        let b = try XCTUnwrap(
            ExercisesRepository.listByCategory(category: category).first { $0.name == "动作B" }
        )
        XCTAssertThrowsError(
            try ExercisesRepository.update(context: context, exercise: b, name: "动作A")
        )
    }

    func testDuplicateCategoryNameThrows() throws {
        try CategoriesRepository.create(context: context, name: "自定义分类")
        XCTAssertThrowsError(
            try CategoriesRepository.create(context: context, name: " 自定义分类 ")
        )
    }

    // MARK: - Normalizer

    func testNormalizerMergesDuplicateCategoriesAndRelinksExercises() throws {
        // Insert a duplicate directly, bypassing the repository guard, to
        // simulate data written by an older build.
        let dupe = DailyTrainingManager.Category(name: " 脚踝 ", emoji: "🦶", sortOrder: 99)
        context.insert(dupe)
        let stray = Exercise(category: dupe, name: "历史遗留动作", groupLabel: "放松")
        context.insert(stray)
        try context.save()

        try CategoriesNormalizer.normalize(context: context)

        let ankles = try CategoriesRepository.list(context: context).filter {
            $0.name.trimmingCharacters(in: .whitespaces) == "脚踝"
        }
        XCTAssertEqual(ankles.count, 1, "duplicate categories were not merged")
        let names = ExercisesRepository.listByCategory(category: ankles[0]).map(\.name)
        XCTAssertTrue(names.contains("历史遗留动作"), "exercise was not re-linked to the surviving category")
    }

    func testNormalizerAssignsContiguousSortOrder() throws {
        try CategoriesNormalizer.normalize(context: context)
        let orders = try CategoriesRepository.list(context: context).map(\.sortOrder)
        XCTAssertEqual(orders, Array(0..<orders.count))
    }

    // MARK: - Copying

    func testCopySessionToDateAppendsWithoutDuplicating() throws {
        let category = try firstCategory()
        let picked = Array(ExercisesRepository.listByCategory(category: category).prefix(3))
        let source = try SessionsRepository.getOrCreate(context: context, date: "2026-09-01")
        _ = try SessionsRepository.addExercises(context: context, session: source, exercises: picked)

        let added = try TemplatesRepository.copySessionToDate(
            context: context, sourceDate: "2026-09-01", targetDate: "2026-09-02", mode: .append
        )
        XCTAssertEqual(added, picked.count)

        // Copying again must not duplicate the same exercises.
        let secondPass = try TemplatesRepository.copySessionToDate(
            context: context, sourceDate: "2026-09-01", targetDate: "2026-09-02", mode: .append
        )
        XCTAssertEqual(secondPass, 0)

        let target = try SessionsRepository.getOrCreate(context: context, date: "2026-09-02")
        XCTAssertEqual(SessionsRepository.listItems(session: target).count, picked.count)
    }

    func testCopySessionOverwriteReplacesTarget() throws {
        let category = try firstCategory()
        let all = ExercisesRepository.listByCategory(category: category)
        let source = try SessionsRepository.getOrCreate(context: context, date: "2026-09-03")
        _ = try SessionsRepository.addExercises(
            context: context, session: source, exercises: Array(all.prefix(2))
        )
        let target = try SessionsRepository.getOrCreate(context: context, date: "2026-09-04")
        _ = try SessionsRepository.addExercises(
            context: context, session: target, exercises: Array(all.suffix(3))
        )

        _ = try TemplatesRepository.copySessionToDate(
            context: context, sourceDate: "2026-09-03", targetDate: "2026-09-04", mode: .overwrite
        )
        let names = SessionsRepository.listItems(session: target).map(\.name)
        XCTAssertEqual(Set(names), Set(all.prefix(2).map(\.name)))
    }

    func testCopyToSameDateIsANoOp() throws {
        let copied = try TemplatesRepository.copySessionToDate(
            context: context, sourceDate: "2026-09-05", targetDate: "2026-09-05", mode: .append
        )
        XCTAssertEqual(copied, 0)
    }

    // MARK: - Template resolution

    func testLegacyTemplateWithoutStableKeysStillResolvesByName() throws {
        let category = try firstCategory()
        let picked = Array(ExercisesRepository.listByCategory(category: category).prefix(2))

        // Mimics a template written before uuid/naturalKey existed: only a
        // name snapshot survives the tolerant decoder.
        let legacyJSON = """
        [\(picked.map { #"{"nameSnapshot":"\#($0.name)","exercisePersistentID":"x-coredata://OLD/Exercise/p1"}"# }.joined(separator: ","))]
        """
        let template = WorkoutTemplate(name: "旧模板")
        template.itemsJSON = Data(legacyJSON.utf8)
        context.insert(template)
        try context.save()

        let result = try TemplatesRepository.applyTemplate(
            context: context, template: template, targetDate: "2026-09-06", mode: .append
        )
        XCTAssertEqual(result.skippedMissing, 0, "legacy template should resolve by name")
        XCTAssertEqual(result.added, picked.count)

        // Applying should have healed the template with stable keys.
        XCTAssertTrue(template.items.allSatisfy { !$0.exerciseUUID.isEmpty })
    }

    func testTemplateReportsGenuinelyMissingExercises() throws {
        let template = WorkoutTemplate(name: "缺失模板")
        template.items = [
            TemplateItemSnapshot(
                exerciseUUID: UUID().uuidString,
                naturalKey: "no-such:group:name",
                nameSnapshot: "根本不存在的动作"
            )
        ]
        context.insert(template)
        try context.save()

        let result = try TemplatesRepository.applyTemplate(
            context: context, template: template, targetDate: "2026-09-07", mode: .append
        )
        XCTAssertEqual(result.skippedMissing, 1)
        XCTAssertEqual(result.added, 0)
        XCTAssertNotNil(result.notice)
    }
}
