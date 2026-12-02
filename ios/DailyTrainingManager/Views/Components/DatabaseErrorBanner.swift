import SwiftData
import SwiftUI

enum DatabaseBootstrap {
    /// Main-actor isolated: seeding runs on `container.mainContext` and the
    /// failure path publishes to `AppState`, which drives the view tree.
    @MainActor
    static func makeContainer() -> ModelContainer {
        do {
            let container = try ModelContainerFactory.make()
            AppState.shared.setDbError(nil)
            return container
        } catch {
            AppState.shared.setDbError(AppState.dbUnavailableMessage(error))
            do {
                return try ModelContainerFactory.make(inMemory: true)
            } catch {
                fatalError("无法初始化内存数据库: \(error)")
            }
        }
    }
}

struct DatabaseErrorBanner: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        if let message = appState.dbError {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(AppTheme.warm)
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(AppTheme.ink)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity)
            .background(AppTheme.warmSoft)
            .overlay(alignment: .bottom) {
                Rectangle().fill(AppTheme.warm).frame(height: 1)
            }
            .transition(.move(edge: .top).combined(with: .opacity))
        }
    }
}
