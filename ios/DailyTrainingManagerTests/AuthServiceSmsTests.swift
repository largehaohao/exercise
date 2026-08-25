import XCTest
@testable import DailyTrainingManager

final class AuthServiceSmsTests: XCTestCase {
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

    func testSmsLoginAgainstLocalBackend() async throws {
        let phone = "13600136066"
        let cooldown = try await AuthService.sendSmsCode(phone: phone)
        XCTAssertEqual(cooldown, 60)

        let code = "666666"
        let user = try await AuthService.loginWithSms(phone: phone, code: code)
        XCTAssertEqual(user.username, "136****6066")
        XCTAssertTrue(AuthService.isLoggedIn)

        let me = try await AuthService.me()
        XCTAssertEqual(me.id, user.id)
        XCTAssertEqual(me.username, user.username)
    }
}
