import SwiftUI
import SwiftData

struct HistoryView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppState.self) private var appState

    let onOpenDate: (String) -> Void
    let onStartTraining: () -> Void

    @State private var rows: [SessionProgressRow] = []
    @State private var stats = AggregateStats(avg7: 0, avg30: 0, trainingDays: 0, totalCompleted: 0)
    @State private var pendingDelete: SessionProgressRow?
    @State private var errorMessage: String?

    private var chartPoints: [RecentProgressPoint] {
        StatsService.recentProgress(from: rows, asOfDate: DateFormatting.todayYmd())
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    StatsCardsView(stats: stats)

                    if rows.isEmpty {
                        EmptyStateCard(
                            icon: "chart.bar.xaxis",
                            title: "暂无训练记录",
                            message: "完成今天的第一项训练后，这里会开始记录你的节奏。",
                            actionTitle: "去今日训练",
                            action: onStartTraining
                        )
                    } else {
                        RecentProgressChartView(points: chartPoints)

                        HStack {
                            Text("训练记录").font(.headline)
                            Spacer()
                            Text("\(rows.count) 条记录")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }

                        LazyVStack(spacing: 12) {
                            ForEach(rows) { row in
                                SessionHistoryRow(
                                    row: row,
                                    mutatingDisabled: appState.mutatingDisabled,
                                    onOpen: { onOpenDate(row.session.date) },
                                    onDelete: { pendingDelete = row }
                                )
                            }
                        }
                    }
                }
                .padding()
                // Keeps content readable on iPad/landscape.
                .frame(maxWidth: 700)
                .frame(maxWidth: .infinity)
            }
            .background(AppTheme.background)
            .navigationTitle("历史统计")
            .tint(AppTheme.teal)
        }
        .onAppear(perform: reload)
        .onReceive(NotificationCenter.default.publisher(for: SyncClock.didChange)) { _ in
            reload()
        }
        .confirmDialog(
            title: "删除训练记录",
            message: "删除 \(pendingDelete?.session.date ?? "") 的训练记录？此操作不可恢复。",
            confirmLabel: "删除",
            isPresented: Binding(
                get: { pendingDelete != nil },
                set: { if !$0 { pendingDelete = nil } }
            ),
            role: .destructive
        ) {
            if let row = pendingDelete {
                deleteSession(row)
                pendingDelete = nil
            }
        }
        .alert("操作失败", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private func reload() {
        do {
            rows = try StatsService.listSessionsWithProgress(context: context)
            stats = StatsService.aggregateStats(from: rows, asOfDate: DateFormatting.todayYmd())
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteSession(_ row: SessionProgressRow) {
        guard !appState.mutatingDisabled else { return }
        do {
            try SessionsRepository.deleteSession(context: context, session: row.session)
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct StatsCardsView: View {
    let stats: AggregateStats
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: dynamicTypeSize.isAccessibilitySize ? 1 : 2), spacing: 12) {
            statCard(title: "7 日完成率", value: percent(stats.avg7))
            statCard(title: "30 日完成率", value: percent(stats.avg30))
            statCard(title: "训练天数", value: "\(stats.trainingDays)")
            statCard(title: "总完成项", value: "\(stats.totalCompleted)")
        }
    }

    private func statCard(title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(value)
                .font(.system(.largeTitle, design: .rounded, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(AppTheme.teal)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .surfaceCard()
    }

    private func percent(_ value: Double) -> String {
        String(format: "%.0f%%", value * 100)
    }
}

struct RecentProgressChartView: View {
    let points: [RecentProgressPoint]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("近 7 日完成率")
                .font(.headline)
            Text("有训练的日期才计入统计")
                .font(.caption).foregroundStyle(AppTheme.muted)
            HStack(alignment: .bottom, spacing: 8) {
                ForEach(points) { point in
                    VStack(spacing: 6) {
                        RoundedRectangle(cornerRadius: 4)
                            .fill(point.rate == nil ? Color.secondary.opacity(0.15) : Color.accentColor)
                            .frame(height: barHeight(for: point.rate))
                        Text(shortLabel(for: point.date))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(DateFormatting.formatYmdLong(point.date))
                    .accessibilityValue(point.rate.map { "完成率 \(Int(($0 * 100).rounded()))%" } ?? "未训练")
                }
            }
            .frame(height: 120)
        }
        .padding()
        .surfaceCard()
    }

    private func barHeight(for rate: Double?) -> CGFloat {
        guard let rate else { return 8 }
        return max(8, CGFloat(rate) * 80)
    }

    private func shortLabel(for ymd: String) -> String {
        let parts = ymd.split(separator: "-")
        guard parts.count == 3 else { return ymd }
        return "\(Int(parts[1]) ?? 0)/\(Int(parts[2]) ?? 0)"
    }
}

struct SessionHistoryRow: View {
    let row: SessionProgressRow
    let mutatingDisabled: Bool
    let onOpen: () -> Void
    let onDelete: () -> Void

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(DateFormatting.formatYmdLong(row.session.date))
                        .font(.subheadline.weight(.medium))
                    Spacer()
                    Text("\(row.completed)/\(row.total)")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                ProgressBar(rate: row.rate)
            }
            .padding()
            .surfaceCard()
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button("查看", action: onOpen)
            Button("删除", role: .destructive, action: onDelete)
                .disabled(mutatingDisabled)
        }
    }
}
