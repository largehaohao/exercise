import SwiftData
import SwiftUI

struct ContentView: View {
    @State private var selectedTab: AppTab = .today
    @State private var selectedDate = DateFormatting.todayYmd()
    @State private var showAccount = false
    @State private var dataEpoch = 0

    var body: some View {
        Group {
            TabView(selection: $selectedTab) {
                TodayView(date: $selectedDate)
                    .id("today-\(dataEpoch)")
                    .tabItem {
                        Label("今日", systemImage: "calendar")
                    }
                    .tag(AppTab.today)

                LibraryView()
                    .id("library-\(dataEpoch)")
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
                .id("history-\(dataEpoch)")
                .tabItem {
                    Label("历史", systemImage: "chart.bar")
                }
                .tag(AppTab.history)

                // Not a destination: selecting it opens the account sheet and
                // hands selection straight back to the previous tab. A tab is
                // the most reachable spot for it on a phone, and the other
                // tabs' toolbars are already full.
                Color.clear
                    .tabItem {
                        Label("账号", systemImage: "person.crop.circle")
                    }
                    .tag(AppTab.account)
            }
            .onChange(of: selectedTab) { previous, newValue in
                guard newValue == .account else { return }
                selectedTab = previous == .account ? .today : previous
                showAccount = true
            }
        }
        .overlay(alignment: .top) {
            DatabaseErrorBanner()
        }
        .sheet(isPresented: $showAccount) {
            AccountView(isPresented: $showAccount, onDataChanged: { dataEpoch += 1 })
        }
    }
}

enum AppTab: Hashable {
    case today
    case library
    case history
    case account
}

#Preview {
    ContentView()
        .environment(AppState.shared)
        .modelContainer(try! ModelContainerFactory.make(inMemory: true))
}
