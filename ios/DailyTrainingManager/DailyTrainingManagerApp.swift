import SwiftData
import SwiftUI

@main
@MainActor
struct DailyTrainingManagerApp: App {
    @State private var appState = AppState.shared
    @State private var container: ModelContainer

    init() {
        let made = MainActor.assumeIsolated {
            UITestSupport.resetForUITestIfNeeded()
            return DatabaseBootstrap.makeContainer()
        }
        _container = State(initialValue: made)
        _appState = State(initialValue: AppState.shared)
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(appState)
                .onChange(of: appState.storeGeneration) { _, _ in
                    container = DatabaseBootstrap.makeContainer()
                }
        }
        .modelContainer(container)
    }
}
