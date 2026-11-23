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

    private var bars: [HistoryBar] { HistoryChart.bars(from: points) }
    private var maxPlanned: Int { HistoryChart.maxPlanned(bars) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("近 7 日安排与完成")
                .font(.headline)
            Text("柱高是当天安排的项数，填充是完成的项数")
                .font(.caption).foregroundStyle(AppTheme.muted)
            HStack(alignment: .bottom, spacing: 8) {
                ForEach(bars) { bar in
                    VStack(spacing: 6) {
                        GeometryReader { geo in
                            ZStack(alignment: .bottom) {
                                barContent(bar, available: geo.size.height)
                            }
                            .frame(maxWidth: .infinity, alignment: .bottom)
                        }
                        Text(shortLabel(for: bar.date))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(DateFormatting.formatYmdLong(bar.date))
                    .accessibilityValue(accessibilityValue(for: bar))
                }
            }
            .frame(height: 120)
            ChartLegendView()
        }
        .padding()
        .surfaceCard()
    }

    /// One mark per state, so every legend entry has a bar that draws it. A
    /// recorded 0% day is warm, not the same grey as a half-finished day.
    @ViewBuilder
    private func barContent(_ bar: HistoryBar, available: CGFloat) -> some View {
        let plannedHeight = HistoryChart.height(for: bar.planned, in: available, maxPlanned: maxPlanned)
        switch bar.kind {
        case .unscheduled:
            // No plan is "no data", not a zero-scored day.
            Capsule()
                .fill(Color.secondary.opacity(0.12))
                .overlay(Capsule().strokeBorder(style: StrokeStyle(lineWidth: 1, dash: [4, 3])).foregroundStyle(AppTheme.border))
                .frame(height: 8)
        case .recordedNoCompletion:
            RoundedRectangle(cornerRadius: 5)
                .fill(AppTheme.warmSoft)
                .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(AppTheme.warm, lineWidth: 1))
                .frame(height: plannedHeight)
        case .finished:
            RoundedRectangle(cornerRadius: 5)
                .fill(AppTheme.teal)
                .frame(height: plannedHeight)
        case .partial:
            RoundedRectangle(cornerRadius: 5)
                .fill(Color.secondary.opacity(0.16))
                .frame(height: plannedHeight)
            RoundedRectangle(cornerRadius: 5)
                .fill(AppTheme.teal)
                .frame(height: HistoryChart.height(for: bar.completed, in: available, maxPlanned: maxPlanned))
        }
    }

    private func accessibilityValue(for bar: HistoryBar) -> String {
        switch bar.kind {
        case .unscheduled: return "未安排训练"
        case .recordedNoCompletion: return "安排 \(bar.planned) 项，完成 0 项"
        case .finished: return "安排 \(bar.planned) 项，全部完成"
        case .partial: return "安排 \(bar.planned) 项，完成 \(bar.completed) 项"
        }
    }

    private func shortLabel(for ymd: String) -> String {
        let parts = ymd.split(separator: "-")
        guard parts.count == 3 else { return ymd }
        return "\(Int(parts[1]) ?? 0)/\(Int(parts[2]) ?? 0)"
    }
}

/// The chart draws two quantities per day; without the key the fill reads as
/// the whole bar and the ghost track looks like a missed session.
struct ChartLegendView: View {
    private enum Swatch { case done, planned, zero, none }

    private let entries: [(name: String, swatch: Swatch)] = [
        ("已完成", .done),
        ("已安排 · 未完成", .planned),
        ("已记录 · 0%", .zero),
        ("未安排训练", .none),
    ]

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), alignment: .leading), count: 2), spacing: 8) {
            ForEach(entries, id: \.name) { entry in
                HStack(spacing: 6) {
                    swatchView(entry.swatch).frame(width: 12, height: 12)
                    Text(entry.name)
                        .font(.caption)
                        .foregroundStyle(AppTheme.muted)
                }
            }
        }
    }

    @ViewBuilder private func swatchView(_ kind: Swatch) -> some View {
        switch kind {
        case .done:
            RoundedRectangle(cornerRadius: 3).fill(AppTheme.teal)
        case .planned:
            RoundedRectangle(cornerRadius: 3)
                .fill(Color.secondary.opacity(0.16))
                .overlay(RoundedRectangle(cornerRadius: 3).strokeBorder(AppTheme.border, lineWidth: 1))
        case .zero:
            RoundedRectangle(cornerRadius: 3)
                .fill(AppTheme.warmSoft)
                .overlay(RoundedRectangle(cornerRadius: 3).strokeBorder(AppTheme.warm, lineWidth: 1))
        case .none:
            RoundedRectangle(cornerRadius: 3)
                .fill(Color.secondary.opacity(0.12))
                .overlay(RoundedRectangle(cornerRadius: 3)
                    .strokeBorder(style: StrokeStyle(lineWidth: 1, dash: [3, 2]))
                    .foregroundStyle(AppTheme.border))
        }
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
