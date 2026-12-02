import SwiftUI
import SwiftData

struct HistoryView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppState.self) private var appState

    let onOpenDate: (String) -> Void
    let onStartTraining: () -> Void

    @State private var rows: [SessionProgressRow] = []
    @State private var stats = AggregateStats(avg7: 0, avg30: 0, trainingDays: 0, totalCompleted: 0)
    @State private var statusFilter: HistoryFilter = .all
    @State private var pendingDelete: SessionProgressRow?
    @State private var errorMessage: String?

    private enum HistoryFilter: String, CaseIterable, Identifiable {
        case all = "全部"
        case full = "100% 完赛"
        case partial = "未完成"
        var id: String { rawValue }
    }

    private var filteredRows: [SessionProgressRow] {
        switch statusFilter {
        case .all: return rows
        case .full: return rows.filter { $0.total > 0 && $0.completed >= $0.total }
        case .partial: return rows.filter { $0.total > 0 && $0.completed < $0.total }
        }
    }

    private var streakDays: Int {
        let active = Set(rows.filter { $0.completed > 0 }.map { $0.session.date })
        let today = DateFormatting.todayYmd()
        var cursor = active.contains(today) ? today : DateFormatting.shiftYmd(today, days: -1)
        var count = 0
        while active.contains(cursor) {
            count += 1
            cursor = DateFormatting.shiftYmd(cursor, days: -1)
        }
        return count
    }

    private var bestStreakDays: Int {
        let sorted = Array(Set(rows.filter { $0.completed > 0 }.map { $0.session.date })).sorted()
        var best = 0
        var current = 0
        for i in sorted.indices {
            if i > 0 && DateFormatting.shiftYmd(sorted[i - 1], days: 1) == sorted[i] {
                current += 1
            } else {
                current = 1
            }
            if current > best { best = current }
        }
        return best
    }

    private var chartPoints: [RecentProgressPoint] {
        StatsService.recentProgress(from: rows, asOfDate: DateFormatting.todayYmd())
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    HStack(spacing: 8) {
                        Text(stats.trainingDays > 0 ? "共 \(stats.trainingDays) 次训练 · 累计完成 \(stats.totalCompleted) 项" : "尚无已完成的训练记录")
                            .font(.caption.monospaced())
                            .foregroundStyle(AppTheme.muted)
                        if streakDays > 0 {
                            Text("STREAK \(streakDays)D")
                                .font(.system(size: 10, weight: .bold, design: .monospaced))
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .foregroundStyle(AppTheme.onAccent)
                                .background(AppTheme.teal, in: RoundedRectangle(cornerRadius: 2))
                        }
                        if bestStreakDays > streakDays && bestStreakDays >= 2 {
                            Text("BEST \(bestStreakDays)D")
                                .font(.system(size: 10, weight: .bold, design: .monospaced))
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .foregroundStyle(AppTheme.muted)
                                .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 2))
                                .overlay(RoundedRectangle(cornerRadius: 2).stroke(AppTheme.border, lineWidth: 1))
                        }
                    }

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
                        TrainingHeatmapView(rows: rows, asOfDate: DateFormatting.todayYmd(), onSelectDate: onOpenDate)

                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text("训练记录").font(.headline)
                                Spacer()
                                Text("\(filteredRows.count) 条记录")
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(AppTheme.muted)
                            }
                            HStack(spacing: 8) {
                                ForEach(HistoryFilter.allCases) { option in
                                    let active = statusFilter == option
                                    Button(option.rawValue) {
                                        statusFilter = option
                                    }
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 6)
                                    .foregroundStyle(active ? AppTheme.background : AppTheme.muted)
                                    .background(active ? AppTheme.ink : AppTheme.surface, in: Capsule())
                                    .overlay(Capsule().stroke(active ? AppTheme.ink : AppTheme.border, lineWidth: 1))
                                    .buttonStyle(.plain)
                                }
                            }
                        }

                        LazyVStack(spacing: 12) {
                            ForEach(filteredRows) { row in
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
            .sportCanvas()
            .navigationTitle("历史统计")
            .tint(AppTheme.teal)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        appState.toggleTheme()
                    } label: {
                        Image(systemName: appState.themeMode.toggleIcon)
                    }
                    .accessibilityLabel("切换\(appState.themeMode.toggleLabel)主题")
                }
            }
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
            statCard(index: "01", tag: "7D", title: "7 日完成率", value: percent(stats.avg7), hint: "近 7 天", systemImage: "chart.line.uptrend.xyaxis", highlight: true)
            statCard(index: "02", tag: "30D", title: "30 日完成率", value: percent(stats.avg30), hint: "近 30 天", systemImage: "clock")
            statCard(index: "03", tag: "DAYS", title: "训练天数", value: "\(stats.trainingDays)", hint: "有记录的日子", systemImage: "calendar")
            statCard(index: "04", tag: "TOTAL", title: "总完成项", value: "\(stats.totalCompleted)", hint: "累计完成动作", systemImage: "checkmark")
        }
    }

    private func statCard(index: String, tag: String, title: String, value: String, hint: String, systemImage: String, highlight: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("\(index) / \(tag)")
                    .font(.caption2.monospaced().weight(.bold))
                    .foregroundStyle(highlight ? AppTheme.heroAccent : AppTheme.muted)
                Spacer()
                Image(systemName: systemImage)
                    .font(.caption)
                    .foregroundStyle(highlight ? AppTheme.heroAccent : AppTheme.muted)
            }
            Text(value)
                .font(.system(.largeTitle, design: .default, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(highlight ? AppTheme.heroAccent : AppTheme.ink)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(highlight ? AppTheme.heroInk : AppTheme.ink)
                Text(hint)
                    .font(.caption2)
                    .foregroundStyle(highlight ? AppTheme.heroMuted : AppTheme.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(
            highlight ? AppTheme.heroSurface : AppTheme.surface,
            in: RoundedRectangle(cornerRadius: AppTheme.cardRadius, style: .continuous)
        )
        .overlay {
            RoundedRectangle(cornerRadius: AppTheme.cardRadius, style: .continuous)
                .stroke(AppTheme.border, lineWidth: 1)
        }
        .overlay(alignment: .top) {
            if highlight {
                Rectangle()
                    .fill(AppTheme.heroAccent)
                    .frame(height: 2)
                    .clipShape(UnevenRoundedRectangle(
                        cornerRadii: .init(topLeading: AppTheme.cardRadius, bottomLeading: 0, bottomTrailing: 0, topTrailing: AppTheme.cardRadius),
                        style: .continuous
                    ))
            }
        }
    }

    private func percent(_ value: Double) -> String {
        String(format: "%.0f%%", value * 100)
    }
}

struct RecentProgressChartView: View {
    let points: [RecentProgressPoint]
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var revealed = false

    private var bars: [HistoryBar] { HistoryChart.bars(from: points) }
    private var maxPlanned: Int { HistoryChart.maxPlanned(bars) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("近 7 日安排与完成")
                .font(.headline)
            Text("柱高是当天安排的项数，填充是完成的项数")
                .font(.caption).foregroundStyle(AppTheme.muted)
            Text(summary)
                .font(.caption)
                .foregroundStyle(AppTheme.muted)
                .monospacedDigit()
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
            .animation(reduceMotion ? nil : .easeOut(duration: 0.42), value: revealed)
            .onAppear { revealed = true }
            ChartLegendView()
        }
        .padding()
        .surfaceCard(topRule: AppTheme.ink)
    }

    private var summary: String {
        let trained = points.filter { $0.planned > 0 }.count
        let planned = points.reduce(0) { $0 + $1.planned }
        let completed = points.reduce(0) { $0 + $1.completed }
        return "\(trained) 天有安排 · 共 \(planned) 项 · 完成 \(completed) 项"
    }

    /// One mark per state, so every legend entry has a bar that draws it. A
    /// recorded 0% day is warm, not the same grey as a half-finished day.
    @ViewBuilder
    private func barContent(_ bar: HistoryBar, available: CGFloat) -> some View {
        let full = HistoryChart.height(for: bar.planned, in: available, maxPlanned: maxPlanned)
        let plannedHeight = (revealed || reduceMotion) ? full : min(full, 8)
        switch bar.kind {
        case .unscheduled:
            // No plan is "no data", not a zero-scored day.
            Capsule()
                .fill(Color.secondary.opacity(0.12))
                .overlay(Capsule().strokeBorder(style: StrokeStyle(lineWidth: 1, dash: [4, 3])).foregroundStyle(AppTheme.border))
                .frame(height: 8)
        case .recordedNoCompletion:
            RoundedRectangle(cornerRadius: 2)
                .fill(AppTheme.warmSoft)
                .overlay(RoundedRectangle(cornerRadius: 2).strokeBorder(AppTheme.warm, lineWidth: 1))
                .frame(height: plannedHeight)
        case .finished:
            RoundedRectangle(cornerRadius: 2)
                .fill(AppTheme.teal)
                .frame(height: plannedHeight)
        case .partial:
            RoundedRectangle(cornerRadius: 2)
                .fill(AppTheme.border)
                .frame(height: plannedHeight)
            RoundedRectangle(cornerRadius: 2)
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
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.ink)
                    if row.total > 0 && row.completed == row.total {
                        Text("FULL")
                            .font(.system(size: 10, weight: .bold, design: .monospaced))
                            .padding(.horizontal, 5)
                            .padding(.vertical, 2)
                            .foregroundStyle(AppTheme.onAccent)
                            .background(AppTheme.teal, in: RoundedRectangle(cornerRadius: 2))
                    }
                    Spacer()
                    Text("\(row.completed)/\(row.total)")
                        .font(.subheadline)
                        .monospacedDigit()
                        .foregroundStyle(AppTheme.muted)
                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(AppTheme.muted)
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

/// Compact 12-week training density heatmap mirroring the web TrainingHeatmap.
struct TrainingHeatmapView: View {
    let rows: [SessionProgressRow]
    let asOfDate: String
    let onSelectDate: (String) -> Void

    private let weeks = 12

    private var gridData: (columns: [[(date: String, row: SessionProgressRow?, future: Bool)]], active: Int, full: Int) {
        let byDate = Dictionary(uniqueKeysWithValues: rows.map { ($0.session.date, $0) })
        let todayDate = DateFormatting.date(fromYmd: asOfDate) ?? .now
        let endWeekday = (Calendar.current.component(.weekday, from: todayDate) + 5) % 7
        let start = DateFormatting.shiftYmd(asOfDate, days: -endWeekday - (weeks - 1) * 7)

        var cols: [[(date: String, row: SessionProgressRow?, future: Bool)]] = []
        var active = 0
        var full = 0
        for w in 0..<weeks {
            var col: [(date: String, row: SessionProgressRow?, future: Bool)] = []
            for d in 0..<7 {
                let ymd = DateFormatting.shiftYmd(start, days: w * 7 + d)
                let future = ymd > asOfDate
                let row = future ? nil : byDate[ymd]
                if let row, row.total > 0 {
                    active += 1
                    if row.completed >= row.total { full += 1 }
                }
                col.append((ymd, row, future))
            }
            cols.append(col)
        }
        return (cols, active, full)
    }

    var body: some View {
        let data = gridData
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text("近 12 周训练热力图")
                    .font(.headline)
                Spacer()
                Text("训练 \(data.active) 天 · 满勤 \(data.full) 天")
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(AppTheme.muted)
            }
            HStack(spacing: 4) {
                ForEach(0..<data.columns.count, id: \.self) { w in
                    VStack(spacing: 4) {
                        ForEach(0..<data.columns[w].count, id: \.self) { d in
                            let cell = data.columns[w][d]
                            Button {
                                if !cell.future { onSelectDate(cell.date) }
                            } label: {
                                RoundedRectangle(cornerRadius: 2)
                                    .fill(cellColor(row: cell.row, future: cell.future))
                                    .aspectRatio(1, contentMode: .fit)
                            }
                            .buttonStyle(.plain)
                            .disabled(cell.future)
                            .accessibilityLabel("\(DateFormatting.formatYmdShort(cell.date))")
                        }
                    }
                }
            }
        }
        .padding()
        .surfaceCard(topRule: AppTheme.ink)
    }

    private func cellColor(row: SessionProgressRow?, future: Bool) -> Color {
        if future { return Color.clear }
        guard let row, row.total > 0 else { return AppTheme.raised }
        if row.completed == 0 { return AppTheme.warmSoft }
        if row.completed >= row.total { return AppTheme.teal }
        return row.rate >= 0.5 ? AppTheme.teal.opacity(0.62) : AppTheme.teal.opacity(0.28)
    }
}
