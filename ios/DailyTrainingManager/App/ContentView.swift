import SwiftData
import SwiftUI

struct ContentView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @Environment(AppState.self) private var appState

    @State private var selectedTab: AppTab = .today
    @State private var selectedDate = DateFormatting.todayYmd()
    @State private var showAccount = false
    @State private var dataEpoch = 0
    @State private var autoSync = AutoSyncService()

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
        .preferredColorScheme(appState.themeMode.colorScheme)
        .tint(AppTheme.teal)
        .safeAreaInset(edge: .top, spacing: 0) {
            VStack(spacing: 0) {
                DatabaseErrorBanner()
                if let text = syncStatusText {
                    HStack {
                        Spacer(minLength: 0)
                        Button {
                            showAccount = true
                        } label: {
                            Label(text, systemImage: syncStatusIsWarning ? "exclamationmark.icloud" : "icloud")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(syncStatusIsWarning ? AppTheme.warm : AppTheme.teal)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 44)
                                .background(syncStatusIsWarning ? AppTheme.warmSoft : AppTheme.tealSoft, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("打开账号与同步")
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 6)
                }
            }
        }
        .sheet(isPresented: $showAccount) {
            AccountView(
                isPresented: $showAccount,
                onDataChanged: {
                    autoSync.clearHold()
                    dataEpoch += 1
                },
                onStoreReload: { appState.reloadStore() }
            )
        }
        .task {
            await autoSync.run(
                context: modelContext,
                appState: appState,
                ignoreHold: true,
                onPulled: { dataEpoch += 1 }
            )
        }
        .onChange(of: appState.storeGeneration) { _, _ in
            Task {
                await autoSync.run(
                    context: modelContext,
                    appState: appState,
                    ignoreHold: true,
                    onPulled: { dataEpoch += 1 }
                )
            }
        }
        .onChange(of: scenePhase) { _, phase in
            guard phase == .active else { return }
            Task {
                await autoSync.run(
                    context: modelContext,
                    appState: appState,
                    onPulled: { dataEpoch += 1 }
                )
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: SyncClock.didChange)) { _ in
            autoSync.schedule(
                context: modelContext,
                appState: appState,
                onPulled: { dataEpoch += 1 }
            )
        }
    }

    private var isSyncError: Bool {
        if case .error = appState.syncStatus { return true }
        return false
    }

    private var syncStatusIsWarning: Bool {
        appState.syncStatus == .conflict || isSyncError
    }

    private var syncStatusText: String? {
        switch appState.syncStatus {
        case .offline, .idle:
            return nil
        case .syncing:
            return "同步中…"
        case .conflict:
            return "有冲突待处理"
        case .error:
            return "待同步 · 本地已保存"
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
