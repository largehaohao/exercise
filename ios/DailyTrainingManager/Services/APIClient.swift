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
    let createdAt: Int64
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

enum APIClient {
    /// Backend API. Override with Info.plist `APIBaseURL` when needed.
    static var baseURL: URL { resolveBaseURL() }

    static func resolveBaseURL(
        infoValue: String? = Bundle.main.object(forInfoDictionaryKey: "APIBaseURL") as? String
    ) -> URL {
        let trimmed = infoValue?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !trimmed.isEmpty, let url = URL(string: trimmed) {
            return url
        }
        #if DEBUG
        return URL(string: "http://localhost:8080")!
        #else
        return URL(string: "https://daily-training-manager.vercel.app")!
        #endif
    }

    private nonisolated static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 8
        config.timeoutIntervalForResource = 12
        config.waitsForConnectivity = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config)
    }()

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
        timeoutSeconds: Double
    ) async throws -> T {
        let pathCopy = path
        let methodCopy = method
        let authedCopy = authed
        let bodyCopy = bodyData
        let base = baseURL

        return try await withThrowingTaskGroup(of: T.self) { group in
            group.addTask {
                try await perform(
                    baseURL: base,
                    path: pathCopy,
                    method: methodCopy,
                    bodyData: bodyCopy,
                    authed: authedCopy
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
        authed: Bool
    ) async throws -> T {
        guard let url = makeURL(baseURL: baseURL, path: path) else {
            throw APIError.message("无效 API 地址")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 8
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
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
