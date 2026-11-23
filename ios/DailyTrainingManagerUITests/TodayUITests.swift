import XCTest

/// The Today tab is the app's main task: pick a day, assemble it, record
/// completion, keep notes, delete again.
final class TodayUITests: UITestCase {

    func testEmptyDayNamesTodayAndOffersBothEntryPoints() {
        require("开始今天的训练")
        require("从动作库添加项目，或复用一份模板来快速开始。")
        require("从库添加")
        require("复制/模板")
        require("已完成 0 / 0")
    }

    func testAddingFromLibraryGrowsTheListAndTheProgress() {
        addFromLibrary(category: "脚踝", name: "提踵")

        require("提踵")
        require("已完成 1 / 1")
        require("剩余 1 项")
        assertGone("开始今天的训练")
    }

    func testCompletingAnItemMovesProgressAndTheWeekMarkForThatDay() {
        addFromLibrary(category: "脚踝", name: "提踵")
        tap("完成 提踵")

        require("已完成 1 / 1")
        require("今天的计划已完成")
        // The week strip cell is a button whose name carries that day's plan.
        let marked = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "完成 1 / 1"))
        XCTAssertTrue(
            marked.firstMatch.waitForExistence(timeout: 10),
            "the week strip did not report today as 完成 1 / 1"
        )
    }

    func testNoteAutosaveMarksTheRowSaved() {
        addFromLibrary(category: "脚踝", name: "提踵")

        let note = app.textFields.matching(NSPredicate(format: "label CONTAINS %@", "提踵")).firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 10), "note field for 提踵 is missing")
        note.tap()
        note.typeText("3 组 × 12")
        app.typeText("\n")

        require("已保存")
    }

    func testSwipeDeleteConfirmsBeforeRemovingTheRow() {
        addFromLibrary(category: "脚踝", name: "提踵")

        let cell = app.cells.matching(NSPredicate(format: "label CONTAINS %@", "提踵")).firstMatch
        XCTAssertTrue(cell.waitForExistence(timeout: 10))
        cell.swipeLeft(velocity: .fast)
        app.buttons.matching(NSPredicate(format: "label == %@", "删除")).firstMatch.tap()
        tap("删除")

        assertGone("提踵")
        require("开始今天的训练")
    }

    func testBatchSelectDeletesOnlyTheSelectedRow() {
        addFromLibrary(category: "脚踝", name: "提踵")
        addFromLibrary(category: "脚踝", name: "足跟拉伸")

        tap("训练操作")
        tap("批量选择")
        tap("选择 提踵")
        require("删除已选（1）").tap()
        tap("删除")

        assertGone("提踵")
        require("足跟拉伸")
        assertGone("批量选择", timeout: 2)
    }

    func testDateNavigationExplainsEachDirectionAndReturnsToToday() {
        tap("后一天")
        require("安排未来的训练")
        require("可以现在排好动作，到日期直接开始。")

        tap("前一天")
        tap("前一天")
        require("这一天没有训练记录")

        tap("回到今天")
        require("开始今天的训练")
    }

    func testSelectAllInAddSheetKeepsPicksHiddenByTheSearchFilter() {
        require("从库添加").tap()
        tap("脚踝")
        tap("提踵")

        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 10), "search field is missing")
        search.tap()
        search.typeText("拉伸")

        tap("全选")
        // 提踵 is filtered out; 拉伸 matches 足跟拉伸 + 足背拉伸.
        // The pick made before the filter must survive the select-all.
        require("添加 (3)")
        require("其中 1 个不在当前搜索结果里")
    }

    func testCopySheetPreviewCountsAndHidesWriteModeOnSaveTemplate() {
        addFromLibrary(category: "脚踝", name: "提踵")
        addFromLibrary(category: "脚踝", name: "足跟拉伸")

        tap("复制/模板")
        require("写入方式")

        tap("存模板")
        assertGone("写入方式")

        let nameField = app.textFields.firstMatch
        XCTAssertTrue(nameField.waitForExistence(timeout: 10))
        nameField.tap()
        nameField.typeText("晨间固定")
        tap("保存当前日为模板")

        tap("套模板")
        require("晨间固定")
        require("2 个动作")
        tap("晨间固定")
        require("已存在 2 项将自动跳过 · 将新增 0 项")

        let confirm = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "套用 0 项")).firstMatch
        XCTAssertTrue(confirm.waitForExistence(timeout: 10))
        XCTAssertFalse(confirm.isEnabled, "the confirm button must be disabled when the preview adds nothing")

        tap("关闭")
        require("已完成 0 / 2")
    }
}
