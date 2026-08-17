import XCTest
@testable import DailyTrainingManager

final class LocalStoreTests: XCTestCase {
    func testAnonymousAndPerUserStoreNames() {
        XCTAssertEqual(LocalStore.storeFileName(userId: nil), "daily-training.store")
        XCTAssertEqual(LocalStore.storeFileName(userId: 42), "daily-training-u42.store")
    }
}

final class APIClientURLTests: XCTestCase {
    func testPlistOverrideWins() {
        let url = APIClient.resolveBaseURL(infoValue: "https://example.test")
        XCTAssertEqual(url.absoluteString, "https://example.test")
    }

    func testBlankPlistFallsBack() {
        let url = APIClient.resolveBaseURL(infoValue: "  ")
        XCTAssertTrue(
            url.absoluteString.contains("localhost")
                || url.absoluteString.contains("vercel.app")
        )
    }
}
