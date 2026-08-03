import SwiftData
import SwiftUI

@main
struct DailyTrainingManagerApp: App {
    @State private var appState = AppState.shared
    private let container = DatabaseBootstrap.makeContainer()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(appState)
        }
        .modelContainer(container)
    }
}
