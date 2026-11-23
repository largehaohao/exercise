import SwiftData
import XCTest
@testable import DailyTrainingManager

/// The note field keeps a debounce timer and an `onDisappear` commit alive
/// after a swipe delete removes the row, so repository writes routinely land on
/// rows that are already gone. They must be dropped, not applied to a deleted
/// model.
@MainActor
final class StaleRowWriteTests: XCTestCase {
    private var container: ModelContainer!
    private var context: ModelContext!

    override func setUpWithError() throws {
        container = try ModelContainerFactory.make(inMemory: true)
        context = container.mainContext
    }

    @discardableResult
    private func makeSession(date: String, count: Int) throws -> TrainingSession {
        let category = try XCTUnwrap(try CategoriesRepository.list(context: context).first)
        let exercises = Array(ExercisesRepository.listByCategory(category: category).prefix(count))
        let session = try SessionsRepository.getOrCreate(context: context, date: date)
        _ = try SessionsRepository.addExercises(context: context, session: session, exercises: exercises)
        return session
    }

    func testRowIsLiveUntilItIsDeleted() throws {
        let session = try makeSession(date: "2026-08-06", count: 2)
        let item = try XCTUnwrap(SessionsRepository.listItems(session: session).first)

        XCTAssertTrue(SessionsRepository.isLive(item, in: context))

        try SessionsRepository.deleteItem(context: context, item: item)

        XCTAssertFalse(SessionsRepository.isLive(item, in: context), "a deleted row must stop accepting writes")
    }

    func testWritesThatArriveAfterTheRowWasDeletedAreDropped() throws {
        let session = try makeSession(date: "2026-08-07", count: 1)
        let item = try XCTUnwrap(SessionsRepository.listItems(session: session).first)
        try SessionsRepository.deleteItem(context: context, item: item)

        // The debounced autosave and the row's onDisappear commit both fire here.
        try SessionsRepository.setNote(context: context, item: item, note: "3 组 × 12")
        try SessionsRepository.setCompleted(context: context, item: item, completed: true)
        try context.save()

        XCTAssertEqual(try context.fetchCount(FetchDescriptor<SessionItem>()), 0,
                       "writing to a deleted row resurrected it")
        XCTAssertTrue(try SessionsRepository.items(context: context, date: "2026-08-07").isEmpty)
    }

    func testBatchDeleteIgnoresRowsThatAreAlreadyGone() throws {
        let session = try makeSession(date: "2026-08-08", count: 3)
        let items = SessionsRepository.listItems(session: session)
        XCTAssertEqual(items.count, 3)
        try SessionsRepository.deleteItem(context: context, item: items[0])

        try SessionsRepository.deleteItems(context: context, items: items)

        XCTAssertEqual(try context.fetchCount(FetchDescriptor<SessionItem>()), 0)
    }

    func testWriteOnALiveRowStillLands() throws {
        let session = try makeSession(date: "2026-08-09", count: 1)
        let item = try XCTUnwrap(SessionsRepository.listItems(session: session).first)

        try SessionsRepository.setNote(context: context, item: item, note: "轻重量")
        try SessionsRepository.setCompleted(context: context, item: item, completed: true)

        let stored = try XCTUnwrap(SessionsRepository.items(context: context, date: "2026-08-09").first)
        XCTAssertEqual(stored.note, "轻重量")
        XCTAssertTrue(stored.completed)
    }
}
