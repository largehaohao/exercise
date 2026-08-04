import Foundation

enum APIError: LocalizedError {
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
}

struct CloudUserDTO: Codable, Hashable {
    let id: Int64
    let username: String
    let createdAt: Int64
}

struct AuthResponseDTO: Codable {
    let token: String
    let user: CloudUserDTO
}

struct MeResponseDTO: Codable {
    let user: CloudUserDTO
}

struct CategoryDTO: Codable {
    var id: Int?
    var name: String
    var emoji: String?
    var sortOrder: Int
}

struct ExerciseDTO: Codable {
    var id: Int?
    var categoryId: Int
    var name: String
    var groupLabel: String
    var note: String?
    var sortOrder: Int
}

struct SessionDTO: Codable {
    var id: Int?
    var date: String
    var createdAt: Int64
    var updatedAt: Int64
}

struct SessionItemDTO: Codable {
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

struct TemplateItemDTO: Codable {
    var exerciseId: Int
    var nameSnapshot: String
}

struct TemplateDTO: Codable {
    var id: Int?
    var name: String
    var createdAt: Int64
    var items: [TemplateItemDTO]
}

struct TrainingDataDTO: Codable {
    var categories: [CategoryDTO]
    var exercises: [ExerciseDTO]
    var sessions: [SessionDTO]
    var sessionItems: [SessionItemDTO]
    var templates: [TemplateDTO]
}

struct SyncSnapshotDTO: Codable {
    var updatedAt: Int64
    var data: TrainingDataDTO?
}

struct PutSyncBody: Codable {
    var updatedAt: Int64
    var data: TrainingDataDTO
    var force: Bool
}

enum APIClient {
    static var baseURL = URL(string: "http://localhost:8080")!

    static func request<T: Decodable>(
        path: String,
        method: String = "GET",
        body: (any Encodable)? = nil,
        authed: Bool = true
    ) async throws -> T {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL else {
            throw APIError.message("无效 API 地址")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if authed, let token = KeychainStore.loadToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.httpBody = try JSONEncoder().encode(AnyEncodable(body))
        }

        let (data, response) = try await URLSession.shared.data(for: request)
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
}
private struct ErrorEnvelope: Codable {
    let error: String
}

private struct ConflictEnvelope: Codable {
    let snapshot: SyncSnapshotDTO
}

private struct AnyEncodable: Encodable {
    private let encodeFunc: (Encoder) throws -> Void
    init(_ value: any Encodable) {
        encodeFunc = { encoder in try value.encode(to: encoder) }
    }
    func encode(to encoder: Encoder) throws {
        try encodeFunc(encoder)
    }
}
