import XCTest

/// Library CRUD, the history report, and the account sheet.
final class LibraryHistoryUITests: UITestCase {

    func testHistoryRecordsACompletedItemAndNamesEveryChartMark() {
        addFromLibrary(category: "脚踝", name: "提踵")
        tap("完成 提踵")

        selectTab("历史")
        require("1 条记录")
        require("近 7 日安排与完成")
        require("7 日完成率")
        // The legend promises four marks; each one has to be drawable.
        require("已完成")
        require("已安排 · 未完成")
        require("已记录 · 0%")
        require("未安排训练")
    }

    func testHistoryEmptyStateLeadsToToday() {
        selectTab("历史")
        require("暂无训练记录")
        tap("去今日训练")
        require("开始今天的训练")
    }

    func testLibraryCreatesACategoryFromTheNamedPlusControl() {
        selectTab("动作库")
        tap("新建分类")

        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10), "新建分类 alert did not appear")
        let field = app.textFields.firstMatch
        field.tap()
        field.typeText("康复自测")
        tap("创建")

        require("康复自测")
    }

    func testLibraryCreatesAnExerciseInsideACategory() {
        selectTab("动作库")
        tap("脚踝")
        tap("新建动作")

        let nameField = app.textFields.firstMatch
        XCTAssertTrue(nameField.waitForExistence(timeout: 10))
        nameField.tap()
        nameField.typeText("单腿站立平衡 · 新增")
        // 分组标签 must stay non-empty for 保存 to enable.
        app.textFields.element(boundBy: 1).tap()
        app.textFields.element(boundBy: 1).typeText("肌力训练")
        tap("保存")

        require("单腿站立平衡 · 新增")
    }

    func testAccountTabOpensTheLoginSheetInsteadOfABlankPage() {
        selectTab("账号")
        require("欢迎回来")
        require("登录后同步你的训练进度")
        require("本地数据仍会保留")
        require("登录并同步")

        tap("短信登录")
        require("获取验证码")
        assertGone("用户名")

        tap("密码登录")
        require("请输入用户名")
    }

    func testRegisterModeAsksForAConfirmationAndRelabelsTheAction() {
        selectTab("账号")
        tap("注册")
        require("再次输入密码")
        require("注册并同步")
    }
}
