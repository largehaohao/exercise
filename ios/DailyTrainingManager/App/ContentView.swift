import SwiftData
import SwiftUI

struct ContentView: View {
    @State private var selectedTab: AppTab = .today
    @State private var selectedDate = DateFormatting.todayYmd()

    var body: some View {
        VStack(spacing: 0) {
            DatabaseErrorBanner()
            TabView(selection: $selectedTab) {
                TodayView(date: $selectedDate)
                    .tabItem {
                        Label("今日", systemImage: "calendar")
                    }
                    .tag(AppTab.today)

                LibraryView()
                    .tabItem {
                        Label("动作库", systemImage: "books.vertical")
                    }
                    .tag(AppTab.library)

                HistoryView(
                    onOpenDate: { date in
                        selectedDate = date
                        selectedTab = .today
                    },
                    onStartTraining: {
                        selectedDate = DateFormatting.todayYmd()
                        selectedTab = .today
                    }
                )
                .tabItem {
                    Label("历史", systemImage: "chart.bar")
                }
                .tag(AppTab.history)
            }
        }
    }
}

enum AppTab: Hashable {
    case today
    case library
    case history
}

#Preview {
    ContentView()
        .environment(AppState.shared)
        .modelContainer(try! ModelContainerFactory.make(inMemory: true))
}
