import SwiftData
import SwiftUI

enum DatabaseBootstrap {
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
            .background(Color.orange.opacity(0.12))
        }
    }
}
