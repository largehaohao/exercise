import SwiftData
import XCTest
@testable import DailyTrainingManager

/// The 从库添加 and template pickers keep a selection while a search filter
/// hides part of the list. Select-all has to act on the visible rows only, and
/// the confirm button's count has to match what the day will actually gain.
@MainActor
final class LibrarySelectionRulesTests: XCTestCase {
    private var container: ModelContainer!
    private var ids: [PersistentIdentifier] = []

    override func setUpWithError() throws {
        container = try ModelContainerFactory.make(inMemory: true)
        let context = container.mainContext
        let category = try XCTUnwrap(try CategoriesRepository.list(context: context).first)
        ids = ExercisesRepository.listByCategory(category: category).prefix(5).map(\.persistentModelID)
        XCTAssertEqual(ids.count, 5, "the seed catalog needs five exercises in one category")
    }

    func testSelectAllKeepsPicksMadeOutsideTheFilter() {
        let hidden = ids[0]
        let visible = [ids[1], ids[2]]

        let next = LibrarySelectionRules.toggled(selected: [hidden], visible: visible)

        XCTAssertEqual(next, [hidden, ids[1], ids[2]], "select-all replaced the selection and dropped the hidden pick")
    }

    func testSelectAllTwiceReleasesOnlyTheVisiblePicks() {
        let hidden = ids[0]
        let visible = [ids[1], ids[2]]
        let selected: Set<PersistentIdentifier> = [hidden, ids[1], ids[2]]

        XCTAssertEqual(LibrarySelectionRules.toggled(selected: selected, visible: visible), [hidden])
    }

    func testTitleFollowsTheVisibleRows() {
        let visible = [ids[0], ids[1]]
        XCTAssertEqual(LibrarySelectionRules.title(selected: [], visible: visible), "全选")
        XCTAssertEqual(LibrarySelectionRules.title(selected: [ids[2]], visible: visible), "全选")
        XCTAssertEqual(LibrarySelectionRules.title(selected: [ids[0], ids[1], ids[2]], visible: visible), "取消全选")
    }

    func testHiddenSelectionCountNamesWhatTheFilterHides() {
        XCTAssertEqual(
            LibrarySelectionRules.hiddenSelectionCount(selected: [ids[0], ids[2]], visible: [ids[0], ids[1]]),
            1
        )
        XCTAssertEqual(
            LibrarySelectionRules.hiddenSelectionCount(selected: [ids[0]], visible: [ids[0], ids[1]]),
            0
        )
    }

    func testEmptyFilterSelectsNothingAndKeepsTheSelection() {
        let visible: [PersistentIdentifier] = []
        XCTAssertFalse(LibrarySelectionRules.allSelected(selected: [ids[0]], visible: visible))
        XCTAssertEqual(LibrarySelectionRules.toggled(selected: [ids[0]], visible: visible), [ids[0]])
    }
}
