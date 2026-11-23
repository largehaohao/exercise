import XCTest
import CoreGraphics
@testable import DailyTrainingManager

/// The history chart draws height = scheduled and fill = completed, and the
/// legend names four marks. A key no bar can draw reads as a missed session,
/// so the state mapping lives in one place and is tested here.
final class HistoryChartTests: XCTestCase {
    private func point(_ date: String, planned: Int, completed: Int) -> RecentProgressPoint {
        RecentProgressPoint(date: date, rate: planned > 0 ? Double(completed) / Double(planned) : nil,
                            planned: planned, completed: completed)
    }

    private func bar(_ planned: Int, _ completed: Int) -> HistoryBar {
        HistoryBar(date: "2026-08-03", planned: planned, completed: completed)
    }

    func testFourDayStatesMapToFourDistinctMarks() {
        XCTAssertEqual(bar(0, 0).kind, .unscheduled)
        XCTAssertEqual(bar(3, 0).kind, .recordedNoCompletion)
        XCTAssertEqual(bar(3, 3).kind, .finished)
        XCTAssertEqual(bar(3, 1).kind, .partial)
    }

    func testRecordedZeroCompletionIsNotDrawnAsAPartialDay() {
        // Both days have a plan and an empty completion; only one of them is a
        // 0% result, and the chart must not show them with the same grey track.
        XCTAssertNotEqual(bar(3, 0).kind, bar(3, 1).kind)
        XCTAssertTrue(bar(3, 0).showsTrack)
        XCTAssertFalse(bar(3, 0).showsFill)
        XCTAssertTrue(bar(3, 1).showsFill)
    }

    func testEveryLegendEntryIsDrawable() {
        let bars = HistoryChart.bars(from: [
            point("2026-08-01", planned: 0, completed: 0),
            point("2026-08-02", planned: 3, completed: 0),
            point("2026-08-03", planned: 3, completed: 3),
            point("2026-08-04", planned: 4, completed: 2),
        ])
        XCTAssertEqual(HistoryChart.renderedKinds(bars), [.unscheduled, .recordedNoCompletion, .finished, .partial])
        XCTAssertEqual(HistoryChart.legendEntries().count, HistoryChart.renderedKinds(bars).count)
    }

    func testBarsKeepDateIdentityAndOrder() {
        let bars = HistoryChart.bars(from: [
            point("2026-08-01", planned: 2, completed: 1),
            point("2026-08-02", planned: 0, completed: 0),
        ])
        XCTAssertEqual(bars.map(\.date), ["2026-08-01", "2026-08-02"])
        XCTAssertEqual(bars.map(\.id), ["2026-08-01", "2026-08-02"])
    }

    func testMaxPlannedNeverDividesByZero() {
        let empty = HistoryChart.bars(from: [point("2026-08-01", planned: 0, completed: 0)])
        XCTAssertEqual(HistoryChart.maxPlanned(empty), 1)
        let busy = HistoryChart.bars(from: [
            point("2026-08-01", planned: 2, completed: 0),
            point("2026-08-02", planned: 9, completed: 9),
        ])
        XCTAssertEqual(HistoryChart.maxPlanned(busy), 9)
    }

    func testBarHeightCarriesThePlanAndTheFillCarriesTheCompletion() {
        let ten = HistoryChart.height(for: 4, in: 100, maxPlanned: 8)
        let five = HistoryChart.height(for: 2, in: 100, maxPlanned: 8)
        XCTAssertEqual(ten, 50, accuracy: 0.001)
        XCTAssertEqual(five, 25, accuracy: 0.001)
        XCTAssertGreaterThan(five, ten * 0.4, "the fill has to stay visibly shorter than the track")
        XCTAssertEqual(HistoryChart.height(for: 0, in: 100, maxPlanned: 8), 0, "no items draws nothing")
    }

    func testSingleItemDayStaysVisible() {
        // A 12-item plan beside a 1-item plan must not flatten the small day
        // into an invisible hairline.
        let height = HistoryChart.height(for: 1, in: 120, maxPlanned: 12)
        XCTAssertGreaterThanOrEqual(height, 6)
    }
}

final class SessionProgressGroupTests: XCTestCase {
    private func slice(_ category: String, _ group: String, _ done: Bool) -> SessionSlice {
        SessionSlice(categoryName: category, groupLabel: group, completed: done)
    }

    func testSingleCategoryBreaksDownByTrainingGroup() {
        let groups = SessionProgressGroups.make([
            slice("脚踝", "放松", true),
            slice("脚踝", "放松", false),
            slice("脚踝", "拉伸", false),
        ])
        XCTAssertEqual(groups, [
            GroupProgress(name: "放松", completed: 1, total: 2),
            GroupProgress(name: "拉伸", completed: 0, total: 1),
        ])
    }

    func testSeveralCategoriesStayOneSegmentEach() {
        let groups = SessionProgressGroups.make([
            slice("脚踝", "放松", true),
            slice("核心", "力量", false),
            slice("核心", "力量", true),
        ])
        XCTAssertEqual(groups.map(\.name), ["脚踝", "核心"])
        XCTAssertEqual(groups[1].completed, 1)
        XCTAssertEqual(groups[1].total, 2)
    }

    func testCompletedRunMergesOnlyNeighbours() {
        XCTAssertEqual(CompletedRun.edge(completed: true, previous: false, next: false), .single)
        XCTAssertEqual(CompletedRun.edge(completed: true, previous: false, next: true), .start)
        XCTAssertEqual(CompletedRun.edge(completed: true, previous: true, next: true), .middle)
        XCTAssertEqual(CompletedRun.edge(completed: true, previous: true, next: false), .end)
        XCTAssertEqual(CompletedRun.edge(completed: false, previous: true, next: true), .none)
    }
}
