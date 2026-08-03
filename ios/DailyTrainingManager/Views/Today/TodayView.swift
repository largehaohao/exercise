import SwiftUI
import SwiftData

struct TodayView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppState.self) private var appState
    @Binding var date: String

    @State private var session: TrainingSession?
    @State private var items: [SessionItem] = []
    @State private var showAddSheet = false
    @State private var showCopySheet = false
    @State private var pendingDelete: SessionItem?
    @State private var selecting = false
    @State private var selectedIDs = Set<PersistentIdentifier>()
    @State private var pendingBatchDelete = false
    @State private var errorMessage: String?

    private var progress: SessionProgress {
        SessionsRepository.progress(for: session ?? TrainingSession(date: date))
    }

    var body: some View {
        NavigationStack {
            Group {
                if items.isEmpty {
                    EmptyStateCard(
                        icon: "✦",
                        title: "今天还没有训练安排",
                        message: "从动作库添加动作，或复制历史训练日 / 套用模板。",
                        actionTitle: "从库添加"
                    ) {
                        if !appState.mutatingDisabled { showAddSheet = true }
                    }
                    .disabled(appState.mutatingDisabled)
                } else {
                    List {
                        ForEach(groupedItems, id: \.category) { group in
                            Section(group.category) {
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
                                    deleteItems(at: offsets, in: group.items)
                                }
                                .onMove { from, to in
                                    guard !appState.mutatingDisabled else { return }
                                    moveItems(from: from, to: to, in: group)
                                }
                            }
                        }
                    }
                    .listStyle(.insetGrouped)
                }
            }
            .navigationTitle("今日训练")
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
                        Button("从库添加") { showAddSheet = true }
                            .disabled(appState.mutatingDisabled)
                        Button("复制/模板") { showCopySheet = true }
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
                    Text("已完成 \(progress.completed) / \(progress.total)")
                        .font(.subheadline.weight(.medium))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(.bar)
                }
            }
        }
        .onAppear(perform: reload)
        .onChange(of: date) { _, _ in
            selecting = false
            selectedIDs.removeAll()
            reload()
        }
        .sheet(isPresented: $showAddSheet) {
            if let session {
                AddFromLibrarySheet(
                    session: session,
                    existingExerciseIDs: Set(items.compactMap { $0.exercise?.persistentModelID }),
                    onAdded: reload
                )
            }
        }
        .sheet(isPresented: $showCopySheet) {
            if let session {
                CopyTemplateSheet(
                    date: date,
                    session: session,
                    hasItems: !items.isEmpty,
                    onApplied: reload
                )
            }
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

    private var groupedItems: [(category: String, items: [SessionItem])] {
        let sorted = items.sorted { $0.sortOrder < $1.sortOrder }
        var groups: [(String, [SessionItem])] = []
        var current = ""
        var bucket: [SessionItem] = []
        for item in sorted {
            if item.categoryName != current {
                if !bucket.isEmpty { groups.append((current, bucket)) }
                current = item.categoryName
                bucket = [item]
            } else {
                bucket.append(item)
            }
        }
        if !bucket.isEmpty { groups.append((current, bucket)) }
        return groups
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

    private func toggleComplete(_ item: SessionItem, completed: Bool) {
        guard !appState.mutatingDisabled else { return }
        do {
            try SessionsRepository.setCompleted(context: context, item: item, completed: completed)
            reload()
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
        guard !appState.mutatingDisabled else { return }
        let targets = offsets.map { groupItems[$0] }
        do {
            try SessionsRepository.deleteItems(context: context, items: targets)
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
