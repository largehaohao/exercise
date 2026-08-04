import SwiftData
import SwiftUI

@main
@MainActor
struct DailyTrainingManagerApp: App {
    @State private var appState = AppState.shared
    private let container: ModelContainer

    init() {
        // Container setup seeds on mainContext and publishes failures to
        // AppState, so it must run on the main actor.
        container = MainActor.assumeIsolated { DatabaseBootstrap.makeContainer() }
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(appState)
        }
        .modelContainer(container)
    }
}
