import XCTest
@testable import DailyTrainingManager

final class AuthServiceProfileTests: XCTestCase {
    override func setUp() {
        super.setUp()
        APIClient.debugBaseURLOverride = URL(string: "http://127.0.0.1:8080")
        AuthService.logout()
    }

    override func tearDown() {
        AuthService.logout()
        APIClient.debugBaseURLOverride = nil
        super.tearDown()
    }

    func testUpdateProfileAgainstLocalBackend() async throws {
        let phone = "13600136088"
        _ = try await AuthService.sendSmsCode(phone: phone)
        _ = try await AuthService.loginWithSms(phone: phone, code: "666666")

        let updated = try await AuthService.updateProfile(nickname: "iOS测试昵称")
        XCTAssertEqual(updated.nickname, "iOS测试昵称")

        let pngData = Data([
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
            0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
            0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
            0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
            0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
            0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
            0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE,
            0x42, 0x60, 0x82,
        ])
        let withAvatar = try await AuthService.uploadAvatar(imageData: pngData, mimeType: "image/png")
        XCTAssertEqual(withAvatar.avatarUrl, "/api/v1/auth/avatars/\(withAvatar.id)")
        XCTAssertEqual(updated.displayName, "iOS测试昵称")

        let me = try await AuthService.me()
        XCTAssertEqual(me.nickname, "iOS测试昵称")
        XCTAssertEqual(me.avatarUrl, "/api/v1/auth/avatars/\(me.id)")
        XCTAssertEqual(me.phone, phone)
    }

    func testAccountIdentityAccessibilityLabelUsesDisplayName() {
        let usernameFallback = CloudUserDTO(
            id: 1,
            username: "largehaohaohao",
            nickname: nil,
            avatarUrl: nil,
            phone: nil,
            createdAt: 0
        )
        let nicknameOverride = CloudUserDTO(
            id: 2,
            username: "largehaohaohao",
            nickname: "练习者",
            avatarUrl: nil,
            phone: nil,
            createdAt: 0
        )

        XCTAssertEqual(
            AccountIdentityPresentation.accessibilityLabel(for: usernameFallback),
            "账号，largehaohaohao"
        )
        XCTAssertEqual(
            AccountIdentityPresentation.accessibilityLabel(for: nicknameOverride),
            "账号，练习者"
        )
    }

    func testLoginScreenPresentationKeepsPrimaryActionCopy() {
        XCTAssertEqual(AccountLoginPresentation.title, "欢迎回来")
        XCTAssertEqual(AccountLoginPresentation.subtitle, "登录后同步你的训练进度")
        XCTAssertEqual(AccountLoginPresentation.primaryActionTitle(for: .login), "登录并同步")
        XCTAssertEqual(AccountLoginPresentation.primaryActionTitle(for: .register), "注册并同步")
        XCTAssertEqual(
            AccountLoginPresentation.primaryActionTitle(for: .register, method: .sms),
            "登录并同步"
        )
        XCTAssertEqual(AccountLoginPresentation.modePrompt(for: .login), "还没有账号？")
        XCTAssertEqual(AccountLoginPresentation.modeToggleTitle(for: .register), "登录")
        XCTAssertEqual(AccountLoginPresentation.localDataNote, "本地数据仍会保留")
    }

    func testAccountSessionStartsLoadingBeforeResolvingExistingLogin() {
        XCTAssertEqual(AccountSessionPresentation.initialState(isLoggedIn: true), .loading)
        XCTAssertEqual(AccountSessionPresentation.initialState(isLoggedIn: false), .loggedOut)
    }
}
