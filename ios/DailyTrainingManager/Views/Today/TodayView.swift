import SwiftUI
import SwiftData

struct TodayView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppState.self) private var appState
    @Binding var date: String
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var session: TrainingSession?
    @State private var items: [SessionItem] = []
    /// Hold the session the sheet operates on, so a sheet can never present
    /// without content. Nil session = we don't open the sheet at all.
    @State private var addSheetSession: TrainingSession?
    @State private var copySheetSession: TrainingSession?
    @State private var pendingDelete: SessionItem?
    @State private var selecting = false
    @State private var selectedIDs = Set<PersistentIdentifier>()
    @State private var pendingBatchDelete = false
    @State private var pendingSwipeDelete: [SessionItem] = []
    @State private var errorMessage: String?
    /// Items scheduled per day of the visible week, so the strip can report
    /// each day instead of decorating today.
    @State private var plan: [String: DayPlan] = [:]
    /// Bumped on completion toggles to recompute progress and fire haptics
    /// without refetching the whole session.
    @State private var completionTick: UInt = 0
    @State private var pendingOnly = false
    @State private var restTimerOpen = false
    @State private var restTimerTrigger = 0
    @State private var focusMode = false

    private var progress: SessionProgress {
        _ = completionTick // recompute when a completion toggles
        guard let session else { return SessionProgress(completed: 0, total: 0) }
        return SessionsRepository.progress(for: session)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 18) {
                        if focusMode {
                            HStack {
                                Text("专注训练 · \(progress.completed)/\(progress.total)")
                                    .font(.caption.monospaced().weight(.bold))
                                    .foregroundStyle(AppTheme.ink)
                                Spacer()
                                Button("退出专注") {
                                    focusMode = false
                                }
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .foregroundStyle(AppTheme.background)
                                .background(AppTheme.ink, in: Capsule())
                                .buttonStyle(.plain)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 10)
                            .surfaceCard(topRule: AppTheme.teal)
                        } else {
                            Text(editorialMetaLine)
                                .font(.caption.monospaced())
                                .foregroundStyle(AppTheme.muted)
                            TrainingProgressCard(
                                completed: progress.completed,
                                total: progress.total,
                                hint: progressHint,
                                groups: groupProgress
                            )
                            if progress.total > 0 && progress.completed >= progress.total {
                                ShareLink(item: workoutShareText) {
                                    Label("分享今日训练战报", systemImage: "square.and.arrow.up")
                                        .font(.caption.weight(.bold))
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 10)
                                        .foregroundStyle(AppTheme.onAccent)
                                        .background(AppTheme.teal, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                                }
                                .buttonStyle(.plain)
                            }
                            dateNavigation
                            if !dynamicTypeSize.isAccessibilitySize { weekStrip }
                        }
                        if !items.isEmpty { filterBar }
                    }
                    .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0))
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
                }
                if items.isEmpty {
                    Section {
                        VStack(spacing: 12) {
                            if let lastDate = lastPlannedDate {
                                Button {
                                    repeatLastSession(from: lastDate)
                                } label: {
                                    Label("重复上次训练（\(DateFormatting.formatYmdShort(lastDate))）", systemImage: "arrow.counterclockwise")
                                        .font(.subheadline.weight(.bold))
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 12)
                                        .foregroundStyle(AppTheme.onAccent)
                                        .background(AppTheme.teal, in: RoundedRectangle(cornerRadius: AppTheme.cardRadius))
                                }
                                .buttonStyle(.plain)
                                .disabled(appState.mutatingDisabled)
                            }
                            EmptyStateCard(
                                icon: "dumbbell",
                                title: emptyTitle,
                                message: emptyMessage,
                                actionTitle: "从库添加",
                                action: { presentAddSheet() },
                                secondaryActionTitle: "复制/模板",
                                secondaryAction: { presentCopySheet() }
                            )
                            .disabled(appState.mutatingDisabled)
                        }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                    }
                } else {
                    ForEach(groupedItems, id: \.category) { group in
                        Section {
                            ForEach(Array(group.items.enumerated()), id: \.element.persistentModelID) { index, item in
                                let previous = index > 0 && group.items[index - 1].completed
                                let next = index + 1 < group.items.count && group.items[index + 1].completed
                                SessionItemRow(
                                    item: item,
                                    selecting: selecting,
                                    mutatingDisabled: appState.mutatingDisabled,
                                    isSelected: selectedIDs.contains(item.persistentModelID),
                                    completedRun: CompletedRun.edge(
                                        completed: item.completed,
                                        previous: previous,
                                        next: next
                                    ),
                                    onToggleSelect: { toggleSelect(item, selected: $0) },
                                    onToggleComplete: { toggleComplete(item, completed: $0) },
                                    onNoteChange: { updateNote(item, note: $0) }
                                )
                            }
                            .onDelete { offsets in
                                guard !appState.mutatingDisabled else { return }
                                confirmDeleteItems(at: offsets, in: group.items)
                            }
                            .onMove { from, to in
                                guard !appState.mutatingDisabled else { return }
                                moveItems(from: from, to: to, in: group)
                            }
                        } header: { sectionHeader(for: group) }
                    }
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .contentMargins(.top, 0)
            .frame(maxWidth: 700)
            .frame(maxWidth: .infinity)
            .sportCanvas()
            .navigationTitle(isToday ? "今日训练" : "训练计划")
            .tint(AppTheme.teal)
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        appState.toggleTheme()
                    } label: {
                        Image(systemName: appState.themeMode.toggleIcon)
                    }
                    .accessibilityLabel("切换\(appState.themeMode.toggleLabel)主题")
                    if !items.isEmpty {
                        Button {
                            restTimerOpen.toggle()
                        } label: {
                            Image(systemName: restTimerOpen ? "timer.circle.fill" : "timer")
                        }
                        .accessibilityLabel(restTimerOpen ? "关闭组间计时器" : "开启组间计时器")
                        EditButton().disabled(appState.mutatingDisabled)
                        Menu {
                            Button(focusMode ? "退出专注模式" : "专注训练模式", systemImage: focusMode ? "arrow.down.right.and.arrow.up.left" : "viewfinder") {
                                focusMode.toggle()
                            }
                            Button(selecting ? "完成选择" : "批量选择", systemImage: "checklist") {
                                selecting.toggle()
                                if !selecting { selectedIDs.removeAll() }
                            }
                            .disabled(appState.mutatingDisabled)
                        } label: {
                            Image(systemName: "ellipsis")
                        }
                        .accessibilityLabel("训练操作")
                    }
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if !items.isEmpty {
                    VStack(spacing: 0) {
                        if restTimerOpen {
                            RestTimerBarView(
                                trigger: restTimerTrigger,
                                onClose: { restTimerOpen = false }
                            )
                            .padding(.horizontal, 16)
                            .padding(.top, 8)
                        }
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 12) { sessionActions }
                            VStack(spacing: 12) { sessionActions }
                        }
                        .padding(.horizontal, 20)
                        .padding(.vertical, 12)
                        .frame(maxWidth: 700)
                        .frame(maxWidth: .infinity)
                        .background(AppTheme.background)
                        .overlay(alignment: .top) {
                            Rectangle().fill(AppTheme.border).frame(height: 1)
                        }
                    }
                    .background(AppTheme.background)
                    .sensoryFeedback(.selection, trigger: completionTick)
                }
            }
        }
        .onAppear(perform: reload)
        .onChange(of: date) { _, _ in
            selecting = false
            selectedIDs.removeAll()
            reload()
        }
        // Presented with `item:` rather than `isPresented:` + `if let`. The old
        // form rendered a completely blank sheet whenever `session` was nil,
        // which is exactly what an empty 从库添加 / 复制模板 sheet looked like.
        .sheet(item: $addSheetSession) { session in
            AddFromLibrarySheet(
                session: session,
                existingExerciseIDs: ExerciseLinks.exerciseIDs(for: items, in: context),
                onAdded: reload
            )
        }
        .sheet(item: $copySheetSession) { session in
            CopyTemplateSheet(
                date: date,
                session: session,
                hasItems: !items.isEmpty,
                onApplied: reload
            )
        }
        .confirmDialog(
            title: "删除动作",
            message: swipeDeleteMessage,
            confirmLabel: "删除",
            isPresented: Binding(
                get: { !pendingSwipeDelete.isEmpty },
                set: { if !$0 { pendingSwipeDelete = [] } }
            ),
            role: .destructive
        ) {
            deleteItems(pendingSwipeDelete)
            pendingSwipeDelete = []
        }
        .confirmDialog(
            title: "删除动作",
            message: "确定删除「\(pendingDelete?.name ?? "")」？",
            confirmLabel: "删除",
            isPresented: Binding(
                get: { pendingDelete != nil },
                set: { if !$0 { pendingDelete = nil } }
            ),
            role: .destructive
        ) {
            if let item = pendingDelete {
                deleteItem(item)
                pendingDelete = nil
            }
        }
        .confirmDialog(
            title: "批量删除",
            message: "确定删除选中的 \(selectedIDs.count) 个动作？",
            confirmLabel: "删除",
            isPresented: $pendingBatchDelete,
            role: .destructive
        ) {
            batchDelete()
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

    private var isToday: Bool { date == DateFormatting.todayYmd() }

    /// Dates are `YYYY-MM-DD`, so string order is date order.
    private var isFuture: Bool { date > DateFormatting.todayYmd() }

    /// An empty day means something different in each direction, and the
    /// starting point differs accordingly.
    private var emptyTitle: String {
        if isToday { return "开始今天的训练" }
        return isFuture ? "安排未来的训练" : "这一天没有训练记录"
    }

    private var emptyMessage: String {
        if isToday { return "从动作库添加项目，或复用一份模板来快速开始。" }
        return isFuture
            ? "可以现在排好动作，到日期直接开始。"
            : "过去的日期不会自动出现训练，需要时从模板或历史日复制一份。"
    }

    private var dateNavigation: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                dateControls
                Spacer(minLength: 0)
                if !isToday { returnToToday }
            }
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) { dateControls }
                if !isToday { returnToToday }
            }
        }
    }

    private var returnToToday: some View {
        Button("回到今天") { date = DateFormatting.todayYmd() }
            .font(.subheadline.weight(.medium)).frame(minHeight: 44)
    }

    @ViewBuilder private var dateControls: some View {
        Button { date = DateFormatting.shiftYmd(date, days: -1) } label: {
            Image(systemName: "chevron.left").frame(width: 44, height: 44)
        }
        .buttonStyle(.plain).accessibilityLabel("前一天")
        DatePicker("训练日期", selection: Binding(
            get: { DateFormatting.date(fromYmd: date) ?? .now },
            set: { date = DateFormatting.ymd(from: $0) }
        ), displayedComponents: .date)
        .labelsHidden().accessibilityLabel("训练日期")
        Button { date = DateFormatting.shiftYmd(date, days: 1) } label: {
            Image(systemName: "chevron.right").frame(width: 44, height: 44)
        }
        .buttonStyle(.plain).accessibilityLabel("后一天")
    }

    private var weekDates: [String] {
        let selected = DateFormatting.date(fromYmd: date) ?? .now
        let weekday = Calendar.current.component(.weekday, from: selected)
        let monday = DateFormatting.shiftYmd(date, days: -((weekday + 5) % 7))
        return (0..<7).map { DateFormatting.shiftYmd(monday, days: $0) }
    }

    private var editorialMetaLine: String {
        let formattedDate = date.replacingOccurrences(of: "-", with: " / ")
        if progress.total == 0 { return "\(formattedDate) · 待安排训练" }
        if progress.completed >= progress.total {
            return "\(formattedDate) · \(progress.total) 项已全部完成"
        }
        let left = progress.total - progress.completed
        return "\(formattedDate) · 计划 \(progress.total) 项 · 剩余 \(left) 项"
    }

    private var filterBar: some View {
        let pendingCount = max(0, progress.total - progress.completed)
        return HStack(spacing: 8) {
            filterChip(title: "全部 \(progress.total)", active: !pendingOnly) {
                pendingOnly = false
            }
            filterChip(title: "未完成 \(pendingCount)", active: pendingOnly) {
                pendingOnly = true
            }
            Spacer(minLength: 0)
        }
    }

    private func filterChip(title: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption.monospacedDigit().weight(.semibold))
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .foregroundStyle(active ? AppTheme.background : AppTheme.muted)
            .background(active ? AppTheme.selectedFill : AppTheme.surface, in: Capsule())
            .overlay(Capsule().stroke(active ? AppTheme.selectedFill : AppTheme.border, lineWidth: 1))
            .buttonStyle(.plain)
    }

    private var workoutShareText: String {
        let lines = items.map { item -> String in
            if let note = item.note, !note.isEmpty {
                return "✓ \(item.name) · \(note)"
            }
            return "✓ \(item.name)"
        }
        return (["\(date) 训练完成 (\(progress.completed)/\(progress.total))"] + lines).joined(separator: "\n")
    }

    private var weekStrip: some View {
        let weekTrained = weekDates.filter { (plan[$0]?.total ?? 0) > 0 }.count
        let weekFull = weekDates.filter {
            guard let p = plan[$0] else { return false }
            return p.total > 0 && p.completed >= p.total
        }.count
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 6) {
                Text("本周").font(.subheadline.weight(.bold))
                Text("\(DateFormatting.formatYmdShort(weekDates[0])) – \(DateFormatting.formatYmdShort(weekDates[6]))")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(AppTheme.muted)
                if weekTrained > 0 {
                    Text("\(weekTrained)天" + (weekFull > 0 ? "·\(weekFull)满" : ""))
                        .font(.caption2.monospaced().weight(.semibold))
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .foregroundStyle(AppTheme.muted)
                        .background(AppTheme.surface, in: Capsule())
                        .overlay(Capsule().stroke(AppTheme.border, lineWidth: 1))
                }
                Spacer(minLength: 0)
                HStack(spacing: 6) {
                    Button { date = DateFormatting.shiftYmd(date, days: -7) } label: {
                        Image(systemName: "chevron.left")
                            .font(.caption2.weight(.semibold))
                            .frame(width: 28, height: 28)
                            .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                            .overlay(RoundedRectangle(cornerRadius: AppTheme.inputRadius).stroke(AppTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("上一周")
                    Button { date = DateFormatting.shiftYmd(date, days: 7) } label: {
                        Image(systemName: "chevron.right")
                            .font(.caption2.weight(.semibold))
                            .frame(width: 28, height: 28)
                            .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                            .overlay(RoundedRectangle(cornerRadius: AppTheme.inputRadius).stroke(AppTheme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("下一周")
                }
            }
            weekLegend
            weekDays
        }
    }

    private var weekLegend: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                legendDot(WeekLegendMark.done, "全部完成")
                legendDot(WeekLegendMark.partial, "部分完成")
                legendDot(WeekLegendMark.zero, "已记录")
                legendDot(WeekLegendMark.none, "未安排")
            }
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 12) {
                    legendDot(WeekLegendMark.done, "全部完成")
                    legendDot(WeekLegendMark.partial, "部分完成")
                }
                HStack(spacing: 12) {
                    legendDot(WeekLegendMark.zero, "已记录")
                    legendDot(WeekLegendMark.none, "未安排")
                }
            }
        }
        .font(.caption2)
        .foregroundStyle(AppTheme.muted)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("每日状态图例：全部完成、部分完成、已记录、未安排")
    }

    private enum WeekLegendMark { case done, partial, zero, none }

    private func legendDot(_ kind: WeekLegendMark, _ title: String) -> some View {
        HStack(spacing: 4) {
            mark(kind).frame(width: 10, height: 10)
            Text(title)
        }
    }

    @ViewBuilder private func mark(_ kind: WeekLegendMark) -> some View {
        switch kind {
        case .done:
            Circle().fill(AppTheme.teal)
        case .partial:
            Circle().fill(AngularGradient(colors: [AppTheme.teal, AppTheme.border], center: .center, angle: .degrees(180)))
        case .zero:
            Circle().stroke(AppTheme.warm, lineWidth: 1.5)
        case .none:
            Circle().stroke(AppTheme.border, style: StrokeStyle(lineWidth: 1, dash: [2, 2]))
        }
    }

    private var weekDays: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(Array(weekDates.enumerated()), id: \.element) { index, day in
                    let isSelected = day == date
                    let isTodayTile = day == DateFormatting.todayYmd()
                    Button { date = day } label: {
                        VStack(spacing: 8) {
                            Text(isTodayTile ? "今天" : Self.weekdayLabels[index])
                                .font(.caption2.weight(isSelected ? .bold : .regular))
                            Text(String(Int(day.suffix(2)) ?? 1))
                                .font(.headline.weight(.bold)).monospacedDigit()
                            dayMark(day, selected: isSelected)
                        }
                        .frame(minWidth: 44, maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .foregroundStyle(isSelected ? AppTheme.selectedInk : AppTheme.ink)
                        .background(
                            isSelected ? AppTheme.selectedFill : AppTheme.surface,
                            in: RoundedRectangle(cornerRadius: AppTheme.inputRadius)
                        )
                        .overlay {
                            RoundedRectangle(cornerRadius: AppTheme.inputRadius)
                                .stroke(
                                    isSelected ? AppTheme.selectedFill : (isTodayTile ? AppTheme.borderStrong : AppTheme.border),
                                    lineWidth: isTodayTile && !isSelected ? 1.5 : 1
                                )
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(DateFormatting.formatYmdLong(day)) · \(planLabel(day))")
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                }
            }
            .containerRelativeFrame(.horizontal)
        }
    }

    private static let weekdayLabels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]

    private enum DayMarkKind {
        case done, partial, zero, none
    }

    private func planState(_ day: String) -> DayMarkKind {
        guard let dayPlan = plan[day], dayPlan.total > 0 else { return .none }
        if dayPlan.completed == dayPlan.total { return .done }
        if dayPlan.completed == 0 { return .zero }
        return .partial
    }

    private func planLabel(_ day: String) -> String {
        guard let dayPlan = plan[day], dayPlan.total > 0 else { return "无安排" }
        return "完成 \(dayPlan.completed) / \(dayPlan.total)"
    }

    /// The mark is that day’s own record: solid when its plan is finished, a
    /// ring at its completion share, warm when it recorded items it never
    /// completed, blank when nothing was scheduled. The outer ring marks today.
    @ViewBuilder private func dayMark(_ day: String, selected: Bool = false) -> some View {
        let rate = plan[day].map(\.rate) ?? 0
        ZStack {
            switch planState(day) {
            case .done:
                Circle().fill(selected ? AppTheme.signal : AppTheme.teal).frame(width: 7, height: 7)
            case .partial:
                ZStack {
                    Circle().stroke(selected ? AppTheme.background.opacity(0.35) : AppTheme.border, lineWidth: 2)
                    Circle().trim(from: 0, to: rate)
                        .stroke(selected ? AppTheme.signal : AppTheme.teal, style: StrokeStyle(lineWidth: 2, lineCap: .butt))
                        .rotationEffect(.degrees(-90))
                }
                .frame(width: 9, height: 9)
            case .zero:
                Circle().fill(AppTheme.warmSoft)
                    .overlay(Circle().stroke(AppTheme.warm, lineWidth: 1.5))
                    .frame(width: 7, height: 7)
            case .none:
                Circle().fill(selected ? AppTheme.background.opacity(0.35) : AppTheme.border.opacity(0.6)).frame(width: 4, height: 4)
            }
        }
        .frame(height: 12)
    }

    @ViewBuilder private var sessionActions: some View {
        if selecting {
            Button("取消选择") { selecting = false; selectedIDs.removeAll() }
                .buttonStyle(.bordered).controlSize(.large)
            Button("删除已选（\(selectedIDs.count)）", role: .destructive) { pendingBatchDelete = true }
                .buttonStyle(.bordered).controlSize(.large)
                .disabled(selectedIDs.isEmpty || appState.mutatingDisabled)
        } else {
            Button { presentCopySheet() } label: {
                Label("复制/模板", systemImage: "square.on.square").frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered).controlSize(.large)
            .disabled(appState.mutatingDisabled)
            Button { presentAddSheet() } label: {
                Label("从库添加", systemImage: "plus").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent).controlSize(.large)
            .foregroundStyle(AppTheme.onAccent)
            .disabled(appState.mutatingDisabled)
        }
    }

    private var progressHint: String {
        if progress.total == 0 { return "从动作库开始创建训练" }
        if progress.completed == progress.total { return isToday ? "今天的计划已完成" : "这一天的计划已完成" }
        let left = progress.total - progress.completed
        return groupProgress.count > 1 ? "分段对应下方各项 · 剩余 \(left) 项" : "剩余 \(left) 项"
    }

    private var swipeDeleteMessage: String {
        if pendingSwipeDelete.count == 1 {
            return "确定删除「\(pendingSwipeDelete[0].name)」？"
        }
        return "确定删除选中的 \(pendingSwipeDelete.count) 个动作？"
    }

    @ViewBuilder
    private func sectionHeader(for group: (category: String, items: [SessionItem])) -> some View {
        let done = group.items.filter(\.completed).count
        let allDone = !group.items.isEmpty && done == group.items.count
        HStack {
            Text(group.category)
            Spacer()
            if selecting {
                Button(categoryAllSelected(group) ? "取消全选" : "全选") {
                    toggleCategory(group, selected: !categoryAllSelected(group))
                }
                .font(.caption)
                .disabled(appState.mutatingDisabled)
            } else {
                Text("\(done)/\(group.items.count)")
                    .font(.caption2.monospaced().weight(.bold))
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .foregroundStyle(allDone ? AppTheme.teal : AppTheme.muted)
                    .background(allDone ? AppTheme.tealSoft : AppTheme.surface, in: Capsule())
                    .overlay(Capsule().stroke(allDone ? AppTheme.teal : AppTheme.border, lineWidth: 1))
            }
        }
    }

    private func categoryAllSelected(_ group: (category: String, items: [SessionItem])) -> Bool {
        !group.items.isEmpty && group.items.allSatisfy { selectedIDs.contains($0.persistentModelID) }
    }

    private func toggleCategory(_ group: (category: String, items: [SessionItem]), selected: Bool) {
        for item in group.items {
            if selected { selectedIDs.insert(item.persistentModelID) }
            else { selectedIDs.remove(item.persistentModelID) }
        }
    }

    private func confirmDeleteItems(at offsets: IndexSet, in groupItems: [SessionItem]) {
        pendingSwipeDelete = offsets.map { groupItems[$0] }
    }

    private func deleteItems(_ targets: [SessionItem]) {
        guard !appState.mutatingDisabled else { return }
        do {
            try SessionsRepository.deleteItems(context: context, items: targets)
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// Category slices, or training groups when the day has only one category.
    private var groupProgress: [GroupProgress] {
        _ = completionTick
        return SessionProgressGroups.make(items.map {
            SessionSlice(categoryName: $0.categoryName, groupLabel: $0.groupLabel, completed: $0.completed)
        })
    }

    /// Clusters by category on first appearance so a category whose items are
    /// non-contiguous in sortOrder still renders a single section header
    /// (walking the sorted list and breaking on change emitted duplicates).
    private var groupedItems: [(category: String, items: [SessionItem])] {
        let filtered = pendingOnly ? items.filter { !$0.completed } : items
        let sorted = filtered.sorted { $0.sortOrder < $1.sortOrder }
        var order: [String] = []
        var buckets: [String: [SessionItem]] = [:]
        for item in sorted {
            if buckets[item.categoryName] == nil { order.append(item.categoryName) }
            buckets[item.categoryName, default: []].append(item)
        }
        return order.map { (category: $0, items: buckets[$0] ?? []) }
    }

    private func reload() {
        do {
            let loaded = try SessionsRepository.getOrCreate(context: context, date: date)
            session = loaded
            items = SessionsRepository.listItems(session: loaded)
            plan = try StatsService.planSummary(context: context, dates: weekDates)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// Resolves the session on demand. `reload()` may not have run yet (or may
    /// have failed), and opening a sheet without a session is what produced a
    /// blank screen — so fetch here and surface any error instead.
    private func currentSession() -> TrainingSession? {
        if let session { return session }
        do {
            let loaded = try SessionsRepository.getOrCreate(context: context, date: date)
            session = loaded
            items = SessionsRepository.listItems(session: loaded)
            return loaded
        } catch {
            errorMessage = "无法打开训练日：\(error.localizedDescription)"
            return nil
        }
    }

    private func presentAddSheet() {
        guard !appState.mutatingDisabled, let session = currentSession() else { return }
        addSheetSession = session
    }

    private func presentCopySheet() {
        guard !appState.mutatingDisabled, let session = currentSession() else { return }
        copySheetSession = session
    }

    private var lastPlannedDate: String? {
        plan.compactMap { key, value in
            key < date && value.total > 0 ? key : nil
        }.max()
    }

    private func repeatLastSession(from sourceDate: String) {
        guard !appState.mutatingDisabled else { return }
        do {
            _ = try TemplatesRepository.copySessionToDate(
                context: context,
                sourceDate: sourceDate,
                targetDate: date,
                mode: .append
            )
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleComplete(_ item: SessionItem, completed: Bool) {
        guard !appState.mutatingDisabled else { return }
        do {
            try SessionsRepository.setCompleted(context: context, item: item, completed: completed)
            // No reload(): the item is observed, and refetching the whole
            // session on every tap forced a full List diff. The week dot for
            // this day is adjusted in place for the same reason.
            if let dayPlan = plan[date] {
                plan[date] = DayPlan(
                    completed: max(0, dayPlan.completed + (completed ? 1 : -1)),
                    total: dayPlan.total
                )
            }
            if completed && restTimerOpen {
                restTimerTrigger += 1
            }
            completionTick &+= 1
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func updateNote(_ item: SessionItem, note: String) {
        guard !appState.mutatingDisabled else { return }
        do {
            try SessionsRepository.setNote(context: context, item: item, note: note)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteItem(_ item: SessionItem) {
        guard !appState.mutatingDisabled else { return }
        do {
            try SessionsRepository.deleteItem(context: context, item: item)
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func batchDelete() {
        guard !appState.mutatingDisabled else { return }
        let targets = items.filter { selectedIDs.contains($0.persistentModelID) }
        do {
            try SessionsRepository.deleteItems(context: context, items: targets)
            selecting = false
            selectedIDs.removeAll()
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleSelect(_ item: SessionItem, selected: Bool) {
        if selected { selectedIDs.insert(item.persistentModelID) }
        else { selectedIDs.remove(item.persistentModelID) }
    }

    private func moveItems(from source: IndexSet, to destination: Int, in group: (category: String, items: [SessionItem])) {
        guard !appState.mutatingDisabled else { return }
        guard let session else { return }
        var flat = items.sorted { $0.sortOrder < $1.sortOrder }
        let groupIDs = group.items.map(\.persistentModelID)
        let indicesInFlat = source.map { groupIDs[$0] }.compactMap { id in flat.firstIndex(where: { $0.persistentModelID == id }) }
        var moving: [SessionItem] = []
        for index in indicesInFlat.sorted(by: >) {
            moving.insert(flat.remove(at: index), at: 0)
        }
        let destFlatIndex: Int
        if destination >= group.items.count {
            destFlatIndex = (flat.lastIndex(where: { $0.categoryName == group.category }) ?? flat.count - 1) + 1
        } else {
            let destID = group.items[destination].persistentModelID
            destFlatIndex = flat.firstIndex(where: { $0.persistentModelID == destID }) ?? flat.count
        }
        flat.insert(contentsOf: moving, at: destFlatIndex)
        do {
            try SessionsRepository.reorder(context: context, session: session, items: flat)
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
