import Foundation

enum AuthService {
    static func register(username: String, password: String) async throws -> CloudUserDTO {
        let res: AuthResponseDTO = try await APIClient.request(
            path: "api/v1/auth/register",
            method: "POST",
            body: AuthCreds(username: username, password: password),
            authed: false
        )
        try KeychainStore.saveToken(res.token)
        LocalStore.claim(userId: res.user.id)
        return res.user
    }

    static func login(username: String, password: String) async throws -> CloudUserDTO {
        let res: AuthResponseDTO = try await APIClient.request(
            path: "api/v1/auth/login",
            method: "POST",
            body: AuthCreds(username: username, password: password),
            authed: false
        )
        try KeychainStore.saveToken(res.token)
        LocalStore.claim(userId: res.user.id)
        return res.user
    }

    static func me() async throws -> CloudUserDTO {
        let res: MeResponseDTO = try await APIClient.request(path: "api/v1/auth/me")
        return res.user
    }

    static func logout() {
        KeychainStore.clearToken()
        LocalStore.release()
    }

    static var isLoggedIn: Bool {
        KeychainStore.loadToken() != nil
    }
}
