import SwiftUI
import SwiftData

struct TodayView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppState.self) private var appState
    @Binding var date: String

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
    /// Bumped on completion toggles to recompute progress and fire haptics
    /// without refetching the whole session.
    @State private var completionTick: UInt = 0

    private var progress: SessionProgress {
        _ = completionTick // recompute when a completion toggles
        guard let session else { return SessionProgress(completed: 0, total: 0) }
        return SessionsRepository.progress(for: session)
    }

    var body: some View {
        NavigationStack {
            Group {
                if items.isEmpty {
                    EmptyStateCard(
                        icon: "✦",
                        title: "今天还没有训练安排",
                        message: "从动作库添加动作，或复制历史训练日 / 套用模板。",
                        actionTitle: "从库添加",
                        action: {
                            if !appState.mutatingDisabled { presentAddSheet() }
                        },
                        secondaryActionTitle: "复制/模板",
                        secondaryAction: {
                            if !appState.mutatingDisabled { presentCopySheet() }
                        }
                    )
                    .disabled(appState.mutatingDisabled)
                } else {
                    List {
                        ForEach(groupedItems, id: \.category) { group in
                            Section {
                                ForEach(group.items, id: \.persistentModelID) { item in
                                    SessionItemRow(
                                        item: item,
                                        selecting: selecting,
                                        mutatingDisabled: appState.mutatingDisabled,
                                        isSelected: selectedIDs.contains(item.persistentModelID),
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
                            } header: {
                                sectionHeader(for: group)
                            }
                        }
                    }
                    .listStyle(.insetGrouped)
                    .scrollContentBackground(.hidden)
                }
            }
            // Keeps rows readable on iPad/landscape instead of stretching a
            // phone layout across the full width.
            .frame(maxWidth: 700)
            .frame(maxWidth: .infinity)
            .navigationTitle("今日训练")
            .tint(AppTheme.teal)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    HStack(spacing: 8) {
                        Button {
                            date = DateFormatting.shiftYmd(date, days: -1)
                        } label: {
                            Image(systemName: "chevron.left")
                        }
                        DatePicker(
                            "",
                            selection: Binding(
                                get: { DateFormatting.date(fromYmd: date) ?? .now },
                                set: { date = DateFormatting.ymd(from: $0) }
                            ),
                            displayedComponents: .date
                        )
                        .labelsHidden()
                        Button {
                            date = DateFormatting.shiftYmd(date, days: 1)
                        } label: {
                            Image(systemName: "chevron.right")
                        }
                    }
                }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if !items.isEmpty {
                        EditButton()
                            .disabled(appState.mutatingDisabled)
                    }
                    if selecting {
                        Button("删除") { pendingBatchDelete = true }
                            .disabled(selectedIDs.isEmpty || appState.mutatingDisabled)
                    }
                    Menu {
                        Button("从库添加") { presentAddSheet() }
                            .disabled(appState.mutatingDisabled)
                        Button("复制/模板") { presentCopySheet() }
                            .disabled(appState.mutatingDisabled)
                        if !items.isEmpty {
                            Button(selecting ? "完成选择" : "批量选择") {
                                selecting.toggle()
                                if !selecting { selectedIDs.removeAll() }
                            }
                            .disabled(appState.mutatingDisabled)
                        }
                    } label: {
                        Image(systemName: "plus.circle")
                    }
                    .disabled(appState.mutatingDisabled)
                }
            }
            .safeAreaInset(edge: .bottom) {
                if !items.isEmpty {
                    VStack(spacing: 8) {
                        ProgressBar(rate: progress.rate)
                            .padding(.horizontal)
                            .animation(.easeOut(duration: 0.25), value: progress.rate)
                        Text(progressHint)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Text("已完成 \(progress.completed) / \(progress.total)")
                            .font(.subheadline.weight(.medium))
                            .monospacedDigit()
                            .accessibilityLabel("已完成 \(progress.completed) 项，共 \(progress.total) 项")
                    }
                    .padding(.vertical, 10)
                    .frame(maxWidth: .infinity)
                    .background(.bar)
                    .sensoryFeedback(.success, trigger: completionTick)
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
                existingExerciseIDs: Set(items.compactMap { $0.exercise?.persistentModelID }),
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

    private var progressHint: String {
        if progress.total == 0 { return "从动作库开始创建训练" }
        if progress.completed == progress.total { return "今天的计划已完成" }
        return "继续保持节奏"
    }

    private var swipeDeleteMessage: String {
        if pendingSwipeDelete.count == 1 {
            return "确定删除「\(pendingSwipeDelete[0].name)」？"
        }
        return "确定删除选中的 \(pendingSwipeDelete.count) 个动作？"
    }

    @ViewBuilder
    private func sectionHeader(for group: (category: String, items: [SessionItem])) -> some View {
        if selecting {
            HStack {
                Text(group.category)
                Spacer()
                Button(categoryAllSelected(group) ? "取消全选" : "全选") {
                    toggleCategory(group, selected: !categoryAllSelected(group))
                }
                .font(.caption)
                .disabled(appState.mutatingDisabled)
            }
        } else {
            Text(group.category)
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

    /// Clusters by category on first appearance so a category whose items are
    /// non-contiguous in sortOrder still renders a single section header
    /// (walking the sorted list and breaking on change emitted duplicates).
    private var groupedItems: [(category: String, items: [SessionItem])] {
        let sorted = items.sorted { $0.sortOrder < $1.sortOrder }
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
        guard let session = currentSession() else { return }
        addSheetSession = session
    }

    private func presentCopySheet() {
        guard let session = currentSession() else { return }
        copySheetSession = session
    }

    private func toggleComplete(_ item: SessionItem, completed: Bool) {
        guard !appState.mutatingDisabled else { return }
        do {
            try SessionsRepository.setCompleted(context: context, item: item, completed: completed)
            // No reload(): the item is observed, and refetching the whole
            // session on every tap forced a full List diff.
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

    private func deleteItems(at offsets: IndexSet, in groupItems: [SessionItem]) {
        confirmDeleteItems(at: offsets, in: groupItems)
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
