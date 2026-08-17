import Foundation
import SwiftData

enum SyncPlan: Equatable {
    case noop
    case push(localUpdatedAt: Int64)
    case pull(remoteUpdatedAt: Int64)
}

enum SyncResult: Equatable {
    case idle
    case pushed
    case pulled
    case conflict(remoteUpdatedAt: Int64)
}

/// Network stays off the main actor; SwiftData access is confined to MainActor hops.
enum SyncService {
    static func plan(localUpdatedAt: Int64, remoteUpdatedAt: Int64, remoteHasData: Bool) -> SyncPlan {
        if !remoteHasData {
            return localUpdatedAt > 0 ? .push(localUpdatedAt: localUpdatedAt) : .noop
        }
        if localUpdatedAt == 0 { return .pull(remoteUpdatedAt: remoteUpdatedAt) }
        if localUpdatedAt > remoteUpdatedAt { return .push(localUpdatedAt: localUpdatedAt) }
        if localUpdatedAt < remoteUpdatedAt { return .pull(remoteUpdatedAt: remoteUpdatedAt) }
        return .noop
    }

    @MainActor
    static func run(context: ModelContext) async throws -> SyncResult {
        let remote: SyncSnapshotDTO = try await APIClient.request(path: "api/v1/sync")
        try Task.checkCancellation()

        let localUpdatedAt = try SyncClock.get(context: context)
        let decided = plan(
            localUpdatedAt: localUpdatedAt,
            remoteUpdatedAt: remote.updatedAt,
            remoteHasData: remote.data != nil
        )

        switch decided {
        case .noop:
            return .idle
        case .pull:
            guard let data = remote.data else { return .idle }
            try SnapshotCodec.importSnapshot(
                context: context,
                data: data,
                updatedAt: remote.updatedAt
            )
            return .pulled
        case .push(let localAt):
            let data = try SnapshotCodec.export(context: context)
            try Task.checkCancellation()
            // Yield so toolbar "关闭" can run before we encode/upload.
            await Task.yield()
            do {
                let saved: SyncSnapshotDTO = try await APIClient.request(
                    path: "api/v1/sync",
                    method: "PUT",
                    body: PutSyncBody(updatedAt: localAt, data: data, force: false)
                )
                try Task.checkCancellation()
                let current = try SyncClock.get(context: context)
                try SyncClock.set(
                    context: context,
                    updatedAt: max(saved.updatedAt, current)
                )
                try context.save()
                return .pushed
            } catch APIError.conflict(let snapshot) {
                return .conflict(remoteUpdatedAt: snapshot.updatedAt)
            }
        }
    }

    @MainActor
    static func resolveUseCloud(context: ModelContext) async throws {
        let remote: SyncSnapshotDTO = try await APIClient.request(path: "api/v1/sync")
        guard let data = remote.data else { return }
        try SnapshotCodec.importSnapshot(
            context: context,
            data: data,
            updatedAt: remote.updatedAt
        )
    }

    @MainActor
    static func resolveOverwriteCloud(context: ModelContext) async throws {
        let localAt = max(try SyncClock.get(context: context), Int64(Date().timeIntervalSince1970 * 1000))
        let data = try SnapshotCodec.export(context: context)
        await Task.yield()
        let saved: SyncSnapshotDTO = try await APIClient.request(
            path: "api/v1/sync",
            method: "PUT",
            body: PutSyncBody(updatedAt: localAt, data: data, force: true)
        )
        try SyncClock.set(context: context, updatedAt: saved.updatedAt)
        try context.save()
    }
}
