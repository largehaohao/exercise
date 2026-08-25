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

    static func sendSmsCode(phone: String) async throws -> Int {
        let res: SmsSendResponse = try await APIClient.request(
            path: "api/v1/auth/sms/send",
            method: "POST",
            body: SmsSendBody(phone: phone),
            authed: false
        )
        return res.cooldownSeconds
    }

    static func loginWithSms(phone: String, code: String) async throws -> CloudUserDTO {
        let res: AuthResponseDTO = try await APIClient.request(
            path: "api/v1/auth/sms/verify",
            method: "POST",
            body: SmsVerifyBody(phone: phone, code: code),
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

    static func updateProfile(nickname: String?) async throws -> CloudUserDTO {
        struct Body: Encodable, Sendable {
            let nickname: String?
        }
        let res: MeResponseDTO = try await APIClient.request(
            path: "api/v1/auth/profile",
            method: "PUT",
            body: Body(nickname: nickname)
        )
        return res.user
    }

    static func uploadAvatar(imageData: Data, mimeType: String) async throws -> CloudUserDTO {
        let ext: String
        switch mimeType {
        case "image/png": ext = "png"
        case "image/webp": ext = "webp"
        default: ext = "jpg"
        }
        return try await APIClient.uploadAvatar(
            imageData: imageData,
            filename: "avatar.\(ext)",
            mimeType: mimeType
        )
    }

    static func logout() {
        KeychainStore.clearToken()
        LocalStore.release()
    }

    static var isLoggedIn: Bool {
        KeychainStore.loadToken() != nil
    }
}
