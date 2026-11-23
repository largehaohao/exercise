import Combine
import Foundation

struct MembershipDTO: Codable, Sendable {
    let status: String
    let expiresAt: Int64?
    let serverNow: Int64
    let environment: String

    var isMock: Bool { environment == "mock" }
}

enum MembershipService {
    static func current() async throws -> MembershipDTO {
        try await APIClient.request(path: "api/v1/membership")
    }
}

enum MembershipPresentation {
    static func label(for membership: MembershipDTO) -> String {
        switch membership.status {
        case "none": return "普通账号"
        case "active":
            guard let expiry = membership.expiresAt, expiry > membership.serverNow else {
                return "暂无法确认会员状态"
            }
            return "会员已开通"
        case "expired": return "会员已到期"
        default: return "暂无法确认会员状态"
        }
    }
}

@MainActor
final class MembershipStatusModel: ObservableObject {
    @Published private(set) var membership: MembershipDTO?
    @Published private(set) var error: String?
    private var generation = 0

    func load(
        userID: Int64,
        fetch: () async throws -> MembershipDTO = { try await MembershipService.current() }
    ) async {
        generation += 1
        let requestGeneration = generation
        let token = KeychainStore.loadToken()
        error = nil
        // A read for an account this device is not holding can never answer, so
        // it ends in a stated state; leaving both fields nil left the section
        // spinning forever.
        guard LocalStore.activeUserId == userID else {
            membership = nil
            error = "暂无法确认会员状态"
            return
        }
        do {
            let result = try await fetch()
            try Task.checkCancellation()
            guard requestGeneration == generation,
                  LocalStore.activeUserId == userID,
                  KeychainStore.loadToken() == token else { return }
            membership = result
        } catch {
            guard !Task.isCancelled, requestGeneration == generation,
                  LocalStore.activeUserId == userID else { return }
            self.error = "暂无法确认会员状态"
        }
    }
}
