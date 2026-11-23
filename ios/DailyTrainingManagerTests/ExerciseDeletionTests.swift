import Foundation
import SwiftData
import XCTest
@testable import DailyTrainingManager

/// Deleting an exercise from 动作库 used to leave the session rows that
/// referenced it pointed at a SwiftData instance with no backing data. Reading
/// one attribute off that instance traps and killed the app, so 从库添加, the
/// 复制/模板 preview, 保存为模板 and day copying were all crashes once a library
/// exercise had been deleted. The rows keep their own name snapshot and the
/// links are detached, so these paths read them as name-only rows instead.
@MainActor
final class ExerciseDeletionTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!

    override func setUpWithError() throws {
        container = try ModelContainerFactory.make(inMemory: true)
        context = container.mainContext
    }

    private func firstCategory() throws -> DailyTrainingManager.Category {
        try XCTUnwrap(try CategoriesRepository.list(context: context).first)
    }

    private func library(_ count: Int) throws -> [Exercise] {
        Array(ExercisesRepository.listByCategory(category: try firstCategory()).prefix(count))
    }

    @discardableResult
    private func fill(_ date: String, count: Int) throws -> TrainingSession {
        let session = try SessionsRepository.getOrCreate(context: context, date: date)
        _ = try SessionsRepository.addExercises(
            context: context, session: session, exercises: try library(count)
        )
        return session
    }

    func testDeletingExerciseDetachesRowsAndKeepsThemReadable() throws {
        let exercises = try library(2)
        let session = try fill("2026-08-10", count: 2)
        let deletedName = exercises[0].name
        let deletedID = exercises[0].persistentModelID

        try ExercisesRepository.delete(context: context, exercise: exercises[0])

        let items = SessionsRepository.listItems(session: session)
        XCTAssertEqual(items.count, 2, "deleting an exercise keeps the day's rows")
        let detached = try XCTUnwrap(items.first { $0.name == deletedName })
        XCTAssertNil(detached.exercise, "the row stops pointing at the deleted exercise")
        XCTAssertNil(ExerciseLinks.exercise(for: detached, in: context))
        XCTAssertEqual(detached.name, deletedName, "the row keeps its name snapshot")
        let libraryUUIDs = Set(ExercisesRepository.listByCategory(category: try firstCategory()).map(\.uuid))
        XCTAssertFalse(libraryUUIDs.contains(exercises[0].uuid), "the exercise is out of the library")
        XCTAssertTrue(libraryUUIDs.contains(exercises[1].uuid))
    }

    func testPickerDoesNotMarkDeletedExerciseAsAdded() throws {
        let exercises = try library(3)
        let session = try fill("2026-08-11", count: 3)
        try ExercisesRepository.delete(context: context, exercise: exercises[1])

        let live = ExerciseLinks.liveIDs(in: context)
        let ids = ExerciseLinks.exerciseIDs(for: SessionsRepository.listItems(session: session), live: live)
        XCTAssertEqual(
            ids,
            Set([exercises[0], exercises[2]].map(\.persistentModelID)),
            "the picker marks the rows whose exercise is still in the library"
        )
        XCTAssertFalse(ids.contains(exercises[1].persistentModelID), "the deleted exercise is not marked")
    }

    func testRowsWithNoExerciseCountAsAddableInCopyPreview() throws {
        let exercises = try library(2)
        let source = try fill("2026-08-12", count: 2)
        try ExercisesRepository.delete(context: context, exercise: exercises[0])
        let target = try SessionsRepository.getOrCreate(context: context, date: "2026-08-13")

        // The preview key comes from CopyTemplateSheet: exercise uuid, else name.
        let live = ExerciseLinks.liveIDs(in: context)
        let targetKeys = Set(
            SessionsRepository.listItems(session: target).map {
                TemplatesRepository.matchKey(
                    exerciseUUID: ExerciseLinks.exercise(for: $0, live: live)?.uuid,
                    name: $0.name
                )
            }
        )
        let sourceItems = SessionsRepository.listItems(session: source)
        let existing = sourceItems.filter {
            targetKeys.contains(
                TemplatesRepository.matchKey(
                    exerciseUUID: ExerciseLinks.exercise(for: $0, live: live)?.uuid,
                    name: $0.name
                )
            )
        }
        XCTAssertEqual(existing.count, 0, "the empty target matches nothing, including name-only rows")
    }

    func testCopyToDateCarriesDeletedExerciseOverByName() throws {
        let exercises = try library(2)
        try fill("2026-08-16", count: 2)
        let deletedName = exercises[0].name
        try ExercisesRepository.delete(context: context, exercise: exercises[0])

        let added = try TemplatesRepository.copySessionToDate(
            context: context, sourceDate: "2026-08-16", targetDate: "2026-08-17", mode: .append
        )
        XCTAssertEqual(added, 2, "the name-only row is copied as well")
        let items = try SessionsRepository.items(context: context, date: "2026-08-17")
        XCTAssertEqual(Set(items.map(\.name)), Set([deletedName, exercises[1].name]))
        XCTAssertNil(items.first { $0.name == deletedName }?.exercise)
    }

    func testSaveSessionAsTemplateSkipsRowsWithoutLiveExercise() throws {
        let exercises = try library(2)
        let session = try fill("2026-08-18", count: 2)
        try ExercisesRepository.delete(context: context, exercise: exercises[0])

        try TemplatesRepository.saveSessionAsTemplate(
            context: context, session: session, name: "删掉一个动作之后"
        )
        let template = try XCTUnwrap(
            try TemplatesRepository.list(context: context).first { $0.name == "删掉一个动作之后" }
        )
        XCTAssertEqual(template.items.count, 1, "only the row with a live exercise becomes a template item")
        XCTAssertEqual(template.items.first?.nameSnapshot, exercises[1].name)
    }

    func testStartupRepairClearsLinksLeftByOlderBuilds() throws {
        // Older builds deleted the exercise without detaching: the link stays.
        let exercises = try library(1)
        let session = try fill("2026-08-19", count: 1)
        let item = try XCTUnwrap(SessionsRepository.listItems(session: session).first)
        let name = exercises[0].name
        context.delete(exercises[0])
        try context.save()

        let repaired = try ExerciseLinks.repairDangling(in: context)
        XCTAssertEqual(repaired, 1)
        XCTAssertNil(item.exercise)
        XCTAssertEqual(item.name, name, "the row keeps the name it recorded")
        XCTAssertEqual(try ExerciseLinks.repairDangling(in: context), 0, "the repair is idempotent")
    }
}
