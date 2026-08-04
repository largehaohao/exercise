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
                    .foregroundStyle(.orange)
                Text(message)
                    .font(.footnote)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity)
            // Opaque-enough backing since this now overlays live content.
            .background(.regularMaterial)
            .background(Color.orange.opacity(0.18))
            .transition(.move(edge: .top).combined(with: .opacity))
        }
    }
}
