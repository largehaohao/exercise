import XCTest
@testable import DailyTrainingManager

final class DateFormattingTests: XCTestCase {
    func testTodayYmdFormat() {
        var components = DateComponents()
        components.year = 2026
        components.month = 7
        components.day = 31
        let date = Calendar.current.date(from: components)!
        XCTAssertEqual(DateFormatting.ymd(from: date), "2026-07-31")
    }

    func testShiftYmd() {
        XCTAssertEqual(DateFormatting.shiftYmd("2026-07-31", days: 1), "2026-08-01")
        XCTAssertEqual(DateFormatting.shiftYmd("2026-07-31", days: -1), "2026-07-30")
    }

    func testFormatYmdRelative() {
        XCTAssertEqual(DateFormatting.formatYmdRelative("2026-08-03", today: "2026-08-03"), "今天")
        XCTAssertEqual(DateFormatting.formatYmdRelative("2026-08-02", today: "2026-08-03"), "昨天")
        XCTAssertEqual(DateFormatting.formatYmdRelative("2026-08-01", today: "2026-08-03"), "前天")
        XCTAssertEqual(DateFormatting.formatYmdRelative("2026-07-15", today: "2026-08-03"), "7月15日")
    }
}
