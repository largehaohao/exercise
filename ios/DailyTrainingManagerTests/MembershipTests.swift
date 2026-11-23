import XCTest
@testable import DailyTrainingManager

@MainActor
final class MembershipTests: XCTestCase {
    func testExpiredMembershipIsNotPresentedAsActive() throws {
        let json = #"{"status":"expired","expiresAt":1700000000000,"serverNow":1800000000000,"environment":"live"}"#
        let dto = try JSONDecoder().decode(MembershipDTO.self, from: Data(json.utf8))
        XCTAssertEqual(MembershipPresentation.label(for: dto), "会员已到期")
    }

    func testNoMembershipAcceptsNullExpiry() throws {
        let json = #"{"status":"none","expiresAt":null,"serverNow":1800000000000,"environment":"live"}"#
        let dto = try JSONDecoder().decode(MembershipDTO.self, from: Data(json.utf8))
        XCTAssertNil(dto.expiresAt)
        XCTAssertEqual(MembershipPresentation.label(for: dto), "普通账号")
    }

    func testActiveMembershipAndMockAreClearlyPresented() {
        let dto = MembershipDTO(status: "active", expiresAt: 2000, serverNow: 1000, environment: "mock")
        XCTAssertEqual(MembershipPresentation.label(for: dto), "会员已开通")
        XCTAssertTrue(dto.isMock)
    }

    func testUnknownStatusIsNotShownAsAnEntitlement() {
        let dto = MembershipDTO(status: "unknown", expiresAt: nil, serverNow: 1000, environment: "live")
        XCTAssertEqual(MembershipPresentation.label(for: dto), "暂无法确认会员状态")
    }

    func testOldEndpointFailureDoesNotSignOut() async {
        let original = LocalStore.activeUserId
        defer { LocalStore.activeUserId = original }
        LocalStore.claim(userId: 7)
        let model = MembershipStatusModel()
        await model.load(userID: 7) { throw APIError.http(status: 404, body: "not found") }
        XCTAssertNil(model.membership)
        XCTAssertEqual(model.error, "暂无法确认会员状态")
        XCTAssertEqual(LocalStore.activeUserId, 7)
    }

    func testLoadForAnAccountThisDeviceDoesNotHoldStatesItself() async {
        let original = LocalStore.activeUserId
        defer { LocalStore.activeUserId = original }
        LocalStore.claim(userId: 7)
        let model = MembershipStatusModel()
        await model.load(userID: 8) { MembershipDTO(status: "active", expiresAt: 2000, serverNow: 1000, environment: "live") }
        XCTAssertNil(model.membership, "a read for another account must not present an entitlement")
        XCTAssertEqual(model.error, "暂无法确认会员状态", "the section must not stay in the loading state forever")
    }

    func testOldAccountResponseCannotReplaceCurrentMembership() async {
        let original = LocalStore.activeUserId
        defer { LocalStore.activeUserId = original }
        LocalStore.claim(userId: 7)
        let model = MembershipStatusModel()
        var resume: CheckedContinuation<MembershipDTO, Never>?
        let old = Task { await model.load(userID: 7) {
            await withCheckedContinuation { resume = $0 }
        } }
        while resume == nil { await Task.yield() }
        LocalStore.claim(userId: 8)
        await model.load(userID: 8) { MembershipDTO(status: "none", expiresAt: nil, serverNow: 1000, environment: "live") }
        resume?.resume(returning: MembershipDTO(status: "active", expiresAt: 2000, serverNow: 1000, environment: "live"))
        await old.value
        XCTAssertEqual(model.membership?.status, "none")
    }
}
