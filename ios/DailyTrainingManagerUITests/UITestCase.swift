import XCTest

/// Shared launch + query helpers for the UI suite.
///
/// The app bundle is not linked into a UI test bundle, so the reset flag is
/// spelled out here and mirrored by `UITestSupport.resetForUITestIfNeeded`.
class UITestCase: XCTestCase {
    var app: XCUIApplication!

    static let resetFlag = "-uitest-reset"

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments += [Self.resetFlag]
        app.launch()
    }

    override func tearDown() {
        app?.terminate()
        app = nil
        super.tearDown()
    }

    // MARK: - Queries

    /// Controls are labelled in Chinese and several views combine into one
    /// accessibility element, so exact-identifier queries are not available.
    @discardableResult
    func require(
        _ label: String,
        timeout: TimeInterval = 10,
        file: StaticString = #filePath,
        line: UInt = #line
    ) -> XCUIElement {
        let predicate = NSPredicate(format: "label CONTAINS %@", label)
        let candidates = [
            app.buttons.matching(predicate).firstMatch,
            app.staticTexts.matching(predicate).firstMatch,
            app.textFields.matching(predicate).firstMatch,
            app.cells.matching(predicate).firstMatch,
            app.descendants(matching: .any).matching(predicate).firstMatch,
        ]
        for candidate in candidates where candidate.waitForExistence(timeout: timeout) {
            return candidate
        }
        XCTFail("never found UI containing “\(label)”\n\(app.debugDescription)", file: file, line: line)
        return app.descendants(matching: .any).matching(predicate).firstMatch
    }

    @discardableResult
    func tap(
        _ label: String,
        timeout: TimeInterval = 10,
        file: StaticString = #filePath,
        line: UInt = #line
    ) -> XCUIElement {
        let element = require(label, timeout: timeout, file: file, line: line)
        element.tap()
        return element
    }

    func assertGone(
        _ label: String,
        timeout: TimeInterval = 10,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let predicate = NSPredicate(format: "label CONTAINS %@", label)
        let present = app.descendants(matching: .any).matching(predicate).firstMatch
            .waitForExistence(timeout: timeout)
        XCTAssertFalse(present, "expected “\(label)” to disappear", file: file, line: line)
    }

    /// Adds one library exercise to the visible day through 从库添加. The empty
    /// state card and the bottom action bar use the same label, so this works
    /// from either state.
    func addFromLibrary(category: String, name: String) {
        require("从库添加").tap()
        tap(category)
        tap(name)
        tap("添加 (")
    }

    func selectTab(_ label: String) {
        tap(label)
    }
}
