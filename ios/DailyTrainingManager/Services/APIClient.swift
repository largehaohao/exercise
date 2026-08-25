import Foundation

enum APIError: LocalizedError, Sendable {
    case message(String)
    case http(status: Int, body: String)
    case conflict(snapshot: SyncSnapshotDTO)

    var errorDescription: String? {
        switch self {
        case .message(let m): return m
        case .http(_, let body): return body.isEmpty ? "请求失败" : body
        case .conflict: return "云端数据较新"
        }
    }

    var isUnauthorized: Bool {
        if case .http(let status, _) = self {
            return status == 401 || status == 403
        }
        return false
    }
}

struct CloudUserDTO: Codable, Hashable, Sendable {
    let id: Int64
    let username: String
    let nickname: String?
    let avatarUrl: String?
    let phone: String?
    let createdAt: Int64

    var displayName: String {
        let trimmed = nickname?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !trimmed.isEmpty { return trimmed }
        return username
    }
}

struct ProfileUpdateBody: Codable, Sendable {
    let nickname: String?
    let avatarUrl: String?
}

struct AuthResponseDTO: Codable, Sendable {
    let token: String
    let user: CloudUserDTO
}

struct MeResponseDTO: Codable, Sendable {
    let user: CloudUserDTO
}

struct CategoryDTO: Codable, Sendable {
    var id: Int?
    var name: String
    var emoji: String?
    var sortOrder: Int
}

struct ExerciseDTO: Codable, Sendable {
    var id: Int?
    var categoryId: Int
    var name: String
    var groupLabel: String
    var note: String?
    var sortOrder: Int
}

struct SessionDTO: Codable, Sendable {
    var id: Int?
    var date: String
    var createdAt: Int64
    var updatedAt: Int64
}

struct SessionItemDTO: Codable, Sendable {
    var id: Int?
    var sessionId: Int
    var exerciseId: Int?
    var name: String
    var categoryName: String
    var groupLabel: String
    var completed: Bool
    var note: String?
    var sortOrder: Int
}

struct TemplateItemDTO: Codable, Sendable {
    var exerciseId: Int
    var nameSnapshot: String
}

struct TemplateDTO: Codable, Sendable {
    var id: Int?
    var name: String
    var createdAt: Int64
    var items: [TemplateItemDTO]
}

struct TrainingDataDTO: Codable, Sendable {
    var categories: [CategoryDTO]
    var exercises: [ExerciseDTO]
    var sessions: [SessionDTO]
    var sessionItems: [SessionItemDTO]
    var templates: [TemplateDTO]
}

struct SyncSnapshotDTO: Codable, Sendable {
    var updatedAt: Int64
    var data: TrainingDataDTO?
}

struct PutSyncBody: Codable, Sendable {
    var updatedAt: Int64
    var data: TrainingDataDTO
    var force: Bool
}

struct AuthCreds: Codable, Sendable {
    let username: String
    let password: String
}

struct SmsSendBody: Codable, Sendable {
    let phone: String
}

struct SmsSendResponse: Codable, Sendable {
    let cooldownSeconds: Int
}

struct SmsVerifyBody: Codable, Sendable {
    let phone: String
    let code: String
}

enum APIClient {
    /// Backend API. Override with Info.plist `APIBaseURL` when needed.
    static var baseURL: URL { resolveBaseURL() }

    #if DEBUG
    /// Test-only override for integration tests against a local backend.
    static var debugBaseURLOverride: URL?
    #endif

    static func resolveBaseURL(
        infoValue: String? = Bundle.main.object(forInfoDictionaryKey: "APIBaseURL") as? String
    ) -> URL {
        #if DEBUG
        if let override = debugBaseURLOverride {
            return override
        }
        #endif
        let trimmed = infoValue?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !trimmed.isEmpty, let url = URL(string: trimmed) {
            return url
        }
        return URL(string: "https://daily-training-manager.vercel.app")!
    }

    private nonisolated static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 8
        config.timeoutIntervalForResource = 12
        config.waitsForConnectivity = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config)
    }()

    static func resolveAssetURL(_ raw: String?) -> URL? {
        guard let raw else { return nil }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            return URL(string: trimmed)
        }
        let path = trimmed.hasPrefix("/") ? String(trimmed.dropFirst()) : trimmed
        return makeURL(baseURL: baseURL, path: path)
    }

    static func uploadAvatar(imageData: Data, filename: String, mimeType: String) async throws -> CloudUserDTO {
        let boundary = "Boundary-\(UUID().uuidString)"
        var body = Data()
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Disposition: form-data; name=\"avatar\"; filename=\"\(filename)\"\r\n".data(using: .utf8)!)
        body.append("Content-Type: \(mimeType)\r\n\r\n".data(using: .utf8)!)
        body.append(imageData)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)

        let res: MeResponseDTO = try await execute(
            path: "api/v1/auth/profile/avatar",
            method: "POST",
            bodyData: body,
            authed: true,
            timeoutSeconds: 20,
            contentType: "multipart/form-data; boundary=\(boundary)"
        )
        return res.user
    }

    static func request<T: Decodable & Sendable>(
        path: String,
        method: String = "GET",
        authed: Bool = true,
        timeoutSeconds: Double = 10
    ) async throws -> T {
        try await execute(
            path: path,
            method: method,
            bodyData: nil,
            authed: authed,
            timeoutSeconds: timeoutSeconds
        )
    }

    static func request<T: Decodable & Sendable, B: Encodable & Sendable>(
        path: String,
        method: String = "GET",
        body: B,
        authed: Bool = true,
        timeoutSeconds: Double = 10
    ) async throws -> T {
        let bodyData = try JSONEncoder().encode(body)
        return try await execute(
            path: path,
            method: method,
            bodyData: bodyData,
            authed: authed,
            timeoutSeconds: timeoutSeconds
        )
    }

    private static func execute<T: Decodable & Sendable>(
        path: String,
        method: String,
        bodyData: Data?,
        authed: Bool,
        timeoutSeconds: Double,
        contentType: String = "application/json"
    ) async throws -> T {
        let pathCopy = path
        let methodCopy = method
        let authedCopy = authed
        let bodyCopy = bodyData
        let contentTypeCopy = contentType
        let base = baseURL

        return try await withThrowingTaskGroup(of: T.self) { group in
            group.addTask {
                try await perform(
                    baseURL: base,
                    path: pathCopy,
                    method: methodCopy,
                    bodyData: bodyCopy,
                    authed: authedCopy,
                    contentType: contentTypeCopy
                )
            }
            group.addTask {
                try await Task.sleep(nanoseconds: UInt64(timeoutSeconds * 1_000_000_000))
                throw APIError.message(
                    "请求超时（\(Int(timeoutSeconds))s）。请确认 backend 在 \(base.absoluteString) 运行。"
                )
            }
            let result = try await group.next()!
            group.cancelAll()
            return result
        }
    }

    nonisolated private static func perform<T: Decodable>(
        baseURL: URL,
        path: String,
        method: String,
        bodyData: Data?,
        authed: Bool,
        contentType: String
    ) async throws -> T {
        guard let url = makeURL(baseURL: baseURL, path: path) else {
            throw APIError.message("无效 API 地址")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 8
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        if authed, let token = KeychainStore.loadToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = bodyData

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: request)
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw APIError.message(
                "无法连接服务器（\(baseURL.host ?? "")）。请确认 backend 已启动：cd backend && go run ./cmd/server"
            )
        }
        guard let http = response as? HTTPURLResponse else {
            throw APIError.message("无效响应")
        }

        if http.statusCode == 409, path.contains("sync"), method == "PUT" {
            if let envelope = try? JSONDecoder().decode(ConflictEnvelope.self, from: data) {
                throw APIError.conflict(snapshot: envelope.snapshot)
            }
        }

        guard (200..<300).contains(http.statusCode) else {
            let text = String(data: data, encoding: .utf8) ?? ""
            if let err = try? JSONDecoder().decode(ErrorEnvelope.self, from: data) {
                throw APIError.message(err.error)
            }
            throw APIError.http(status: http.statusCode, body: text)
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    nonisolated private static func makeURL(baseURL: URL, path: String) -> URL? {
        let trimmed = path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        var root = baseURL.absoluteString
        if !root.hasSuffix("/") { root += "/" }
        return URL(string: root + trimmed)
    }
}

private struct ErrorEnvelope: Codable, Sendable {
    let error: String
}

private struct ConflictEnvelope: Codable, Sendable {
    let snapshot: SyncSnapshotDTO
}
