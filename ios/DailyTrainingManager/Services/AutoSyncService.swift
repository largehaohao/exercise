import Foundation
import SwiftData

enum AutoSyncStatus: Equatable {
    case offline
    case idle
    case syncing
    case conflict
    case error(String)
}

@MainActor
final class AutoSyncService {
    private var running = false
    private var dirty = false
    private var holdConflict = false
    private var debounceTask: Task<Void, Never>?

    func run(
        context: ModelContext,
        appState: AppState,
        ignoreHold: Bool = false,
        onPulled: (() -> Void)? = nil
    ) async {
        guard AuthService.isLoggedIn else {
            holdConflict = false
            appState.syncStatus = .offline
            return
        }
        if holdConflict && !ignoreHold { return }
        if running {
            dirty = true
            return
        }
        running = true
        dirty = false
        appState.syncStatus = .syncing
        var outcome = "ok"
        do {
            let result = try await SyncService.run(context: context)
            switch result {
            case .conflict:
                holdConflict = true
                outcome = "conflict"
                appState.syncStatus = .conflict
            case .pulled:
                holdConflict = false
                appState.syncStatus = .idle
                onPulled?()
            case .pushed, .idle:
                holdConflict = false
                appState.syncStatus = .idle
            }
        } catch {
            dirty = true
            outcome = "error"
            appState.syncStatus = .error(error.localizedDescription)
        }
        running = false
        if outcome == "ok", dirty {
            await run(context: context, appState: appState, onPulled: onPulled)
        }
    }

    func clearHold() {
        holdConflict = false
    }

    func schedule(
        context: ModelContext,
        appState: AppState,
        onPulled: (() -> Void)? = nil
    ) {
        debounceTask?.cancel()
        debounceTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 1_000_000_000)
            guard !Task.isCancelled else { return }
            await run(context: context, appState: appState, onPulled: onPulled)
        }
    }
}
