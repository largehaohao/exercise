import SwiftData
import SwiftUI

@main
struct DailyTrainingManagerApp: App {
    let container: ModelContainer

    init() {
        do {
            container = try ModelContainerFactory.make()
        } catch {
            fatalError("无法初始化本地数据库: \(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
        .modelContainer(container)
    }
}