import SwiftUI
import SwiftData

struct TemplatePanelView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(AppState.self) private var appState
    @Query(sort: \Category.sortOrder) private var categories: [Category]
    @Query(sort: \Exercise.sortOrder) private var allExercises: [Exercise]

    @State private var templates: [WorkoutTemplate] = []
    @State private var selectedTemplate: WorkoutTemplate?
    @State private var editing: TemplateEditorMode?
    @State private var pendingDelete: WorkoutTemplate?
    @State private var notice: String?
    @State private var errorMessage: String?

    var body: some View {
        Group {
            if horizontalSizeClass == .compact {
                compactLayout
            } else {
                splitLayout
            }
        }
        .onAppear(perform: reload)
        .onReceive(NotificationCenter.default.publisher(for: SyncClock.didChange)) { _ in
            reload()
        }
        .sheet(item: $editing) { mode in
            NavigationStack {
                TemplateEditorView(
                    mode: mode,
                    categories: categories,
                    allExercises: allExercises,
                    onCancel: { editing = nil },
                    onSaved: { template in
                        editing = nil
                        reload()
                        selectedTemplate = template
                    }
                )
            }
        }
        .confirmDialog(
            title: "删除模板",
            message: "删除「\(pendingDelete?.name ?? "")」？此操作不可恢复。",
            confirmLabel: "删除",
            isPresented: Binding(
                get: { pendingDelete != nil },
                set: { if !$0 { pendingDelete = nil } }
            ),
            role: .destructive
        ) {
            if let template = pendingDelete {
                deleteTemplate(template)
                pendingDelete = nil
            }
        }
        .alert("操作失败", isPresented: errorBinding) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private var compactLayout: some View {
        NavigationStack {
            templateList(showSelection: false)
                .navigationTitle("模板")
                .navigationDestination(for: WorkoutTemplateNav.self) { nav in
                    if let template = templates.first(where: { $0.persistentModelID == nav.id }) {
                        TemplateDetailView(
                            template: template,
                            allExercises: allExercises,
                            notice: notice,
                            onApply: { applyToToday(template) },
                            onDuplicate: { startFromTemplate(template) },
                            onEdit: { startEdit(template) },
                            onDelete: { pendingDelete = template }
                        )
                    }
                }
        }
    }

    private var splitLayout: some View {
        NavigationSplitView {
            templateList(showSelection: true)
                .navigationTitle("模板")
        } detail: {
            if let selectedTemplate {
                TemplateDetailView(
                    template: selectedTemplate,
                    allExercises: allExercises,
                    notice: notice,
                    onApply: { applyToToday(selectedTemplate) },
                    onDuplicate: { startFromTemplate(selectedTemplate) },
                    onEdit: { startEdit(selectedTemplate) },
                    onDelete: { pendingDelete = selectedTemplate }
                )
            } else {
                ContentUnavailableView("选择模板", systemImage: "doc.text", description: Text("或点击 + 新建模板"))
            }
        }
    }

    @ViewBuilder
    private func templateList(showSelection: Bool) -> some View {
        List {
            ForEach(templates, id: \.persistentModelID) { template in
                if showSelection {
                    templateRow(template)
                        .listRowBackground(
                            selectedTemplate?.persistentModelID == template.persistentModelID
                                ? Color.accentColor.opacity(0.12)
                                : nil
                        )
                } else {
                    NavigationLink(value: WorkoutTemplateNav(id: template.persistentModelID)) {
                        templateRowLabel(template)
                    }
                    .listRowBackground(AppTheme.surface)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .sportCanvas()
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    startCreate()
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel("新建模板")
                .disabled(appState.mutatingDisabled || editing != nil)
            }
        }
        .overlay {
            if templates.isEmpty {
                ContentUnavailableView("暂无模板", systemImage: "doc.text", description: Text("将常用组合保存为模板"))
            }
        }
    }

    private func templateRow(_ template: WorkoutTemplate) -> some View {
        Button {
            selectedTemplate = template
            notice = nil
        } label: {
            templateRowLabel(template)
        }
        .swipeActions {
            Button("删除", role: .destructive) {
                pendingDelete = template
            }
            .disabled(appState.mutatingDisabled)
        }
    }

    private func templateRowLabel(_ template: WorkoutTemplate) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(template.name)
                .foregroundStyle(.primary)
            Text("\(template.items.count) 个动作")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private var errorBinding: Binding<Bool> {
        Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
    }

    private func reload() {
        do {
            templates = try TemplatesRepository.list(context: context)
            if let selectedTemplate,
               !templates.contains(where: { $0.persistentModelID == selectedTemplate.persistentModelID }) {
                self.selectedTemplate = templates.first
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func startCreate() {
        selectedTemplate = nil
        editing = .create
        notice = nil
    }

    private func startEdit(_ template: WorkoutTemplate) {
        selectedTemplate = template
        editing = .edit(template)
        notice = nil
    }

    private func startFromTemplate(_ template: WorkoutTemplate) {
        selectedTemplate = nil
        editing = .duplicate(template)
        notice = nil
    }

    private func applyToToday(_ template: WorkoutTemplate) {
        guard !appState.mutatingDisabled else { return }
        do {
            let result = try TemplatesRepository.applyTemplate(
                context: context,
                template: template,
                targetDate: DateFormatting.todayYmd(),
                mode: .append
            )
            notice = result.notice ?? "已添加 \(result.added) 个动作到今日训练"
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteTemplate(_ template: WorkoutTemplate) {
        guard !appState.mutatingDisabled else { return }
        do {
            try TemplatesRepository.delete(context: context, template: template)
            if selectedTemplate?.persistentModelID == template.persistentModelID {
                selectedTemplate = nil
            }
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct WorkoutTemplateNav: Hashable {
    let id: PersistentIdentifier
}

enum TemplateEditorMode: Identifiable {
    case create
    case edit(WorkoutTemplate)
    case duplicate(WorkoutTemplate)

    var id: String {
        switch self {
        case .create: return "create"
        case .edit(let t): return "edit-\(t.persistentModelID)"
        case .duplicate(let t): return "dup-\(t.persistentModelID)"
        }
    }

    var navigationTitle: String {
        switch self {
        case .create: return "新建模板"
        case .edit: return "编辑模板"
        case .duplicate: return "复制模板"
        }
    }

    var initialName: String {
        switch self {
        case .create: return ""
        case .edit(let t): return t.name
        case .duplicate(let t): return "\(t.name) 副本"
        }
    }
}

struct TemplateDetailView: View {
    @Environment(AppState.self) private var appState

    let template: WorkoutTemplate
    let allExercises: [Exercise]
    let notice: String?
    let onApply: () -> Void
    let onDuplicate: () -> Void
    let onEdit: () -> Void
    let onDelete: () -> Void

    private var groupedItems: [(label: String, items: [TemplateItemSnapshot])] {
        let byUUID = Dictionary(
            allExercises.map { ($0.uuid, $0) },
            uniquingKeysWith: { first, _ in first }
        )
        let byNatural = Dictionary(
            allExercises.map { ($0.naturalKey, $0) },
            uniquingKeysWith: { first, _ in first }
        )
        var map: [String: [TemplateItemSnapshot]] = [:]
        for item in template.items {
            let match = byUUID[item.exerciseUUID] ?? byNatural[item.naturalKey]
            let group = match?.groupLabel ?? "未分组"
            map[group, default: []].append(item)
        }
        return map.keys.sorted().map { key in
            (key, map[key]!.sorted { $0.nameSnapshot.localizedCompare($1.nameSnapshot) == .orderedAscending })
        }
    }

    var body: some View {
        List {
            if let notice {
                Section {
                    Text(notice).foregroundStyle(.orange)
                }
            }
            Section {
                Button("应用到今天", action: onApply)
                    .disabled(appState.mutatingDisabled)
                Button("基于此模板新建", action: onDuplicate)
                    .disabled(appState.mutatingDisabled)
                Button("编辑", action: onEdit)
                    .disabled(appState.mutatingDisabled)
                Button("删除", role: .destructive, action: onDelete)
                    .disabled(appState.mutatingDisabled)
            }
            ForEach(groupedItems, id: \.label) { group in
                Section("\(group.label)（\(group.items.count)）") {
                    ForEach(group.items, id: \.self) { item in
                        Text(item.nameSnapshot)
                            .listRowBackground(AppTheme.surface)
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .sportCanvas()
        .navigationTitle(template.name)
    }
}

struct TemplateEditorView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(AppState.self) private var appState

    let mode: TemplateEditorMode
    let categories: [Category]
    let allExercises: [Exercise]
    let onCancel: () -> Void
    let onSaved: (WorkoutTemplate) -> Void

    @State private var name = ""
    @State private var selectedCategory: Category?
    @State private var selectedExerciseIDs = Set<PersistentIdentifier>()
    @State private var search = ""
    @State private var errorMessage: String?

    private var filteredExercises: [Exercise] {
        guard let selectedCategory else { return [] }
        let catID = selectedCategory.persistentModelID
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return allExercises.filter { exercise in
            exercise.category?.persistentModelID == catID
                && (query.isEmpty
                    || exercise.name.lowercased().contains(query)
                    || exercise.groupLabel.lowercased().contains(query))
        }
    }

    private var selectableIDs: [PersistentIdentifier] {
        filteredExercises.map(\.persistentModelID)
    }

    var body: some View {
        VStack(spacing: 0) {
            Form {
                Section {
                    TextField("模板名称", text: $name)
                    Text("已选择 \(selectedExerciseIDs.count) 个动作")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    if hiddenSelectionCount > 0 {
                        Text("其中 \(hiddenSelectionCount) 个不在当前分类/搜索结果里")
                            .font(.caption)
                            .foregroundStyle(AppTheme.muted)
                    }
                }
            }
            .frame(maxHeight: 120)

            if !categories.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        ForEach(categories, id: \.persistentModelID) { category in
                            Button {
                                selectedCategory = category
                            } label: {
                                HStack(spacing: 4) {
                                    if let emoji = category.emoji { Text(emoji) }
                                    Text(category.name)
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .background(
                                    selectedCategory?.persistentModelID == category.persistentModelID
                                        ? Color.accentColor.opacity(0.2)
                                        : Color.secondary.opacity(0.12),
                                    in: Capsule()
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal)
                }
            }

            HStack {
                Button(LibrarySelectionRules.title(
                    selected: selectedExerciseIDs,
                    visible: selectableIDs
                )) {
                    selectedExerciseIDs = LibrarySelectionRules.toggled(
                        selected: selectedExerciseIDs,
                        visible: selectableIDs
                    )
                }
                .disabled(selectableIDs.isEmpty || appState.mutatingDisabled)
                Spacer()
            }
            .font(.subheadline)
            .padding(.horizontal)

            List(filteredExercises, id: \.persistentModelID) { exercise in
                Button {
                    toggleExercise(exercise)
                } label: {
                    HStack {
                        Image(systemName: selectedExerciseIDs.contains(exercise.persistentModelID) ? "checkmark.square.fill" : "square")
                        VStack(alignment: .leading) {
                            Text(exercise.name)
                            Text(exercise.groupLabel).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                .disabled(appState.mutatingDisabled)
            }
            .searchable(text: $search, prompt: "搜索动作")

            HStack {
                Button("取消") {
                    onCancel()
                    dismiss()
                }
                Spacer()
                Button("保存模板") { save() }
                    .buttonStyle(.borderedProminent)
                    .foregroundStyle(AppTheme.onAccent)
                    .disabled(appState.mutatingDisabled || !canSave)
            }
            .padding()
        }
        .navigationTitle(mode.navigationTitle)
        .onAppear(perform: setup)
        .alert("操作失败", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private var hiddenSelectionCount: Int {
        LibrarySelectionRules.hiddenSelectionCount(selected: selectedExerciseIDs, visible: selectableIDs)
    }

    private var canSave: Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !selectedExerciseIDs.isEmpty
    }

    private func setup() {
        name = mode.initialName
        selectedCategory = categories.first
        switch mode {
        case .create:
            selectedExerciseIDs = []
        case .edit(let template), .duplicate(let template):
            let uuids = Set(template.items.map(\.exerciseUUID).filter { !$0.isEmpty })
            let naturals = Set(template.items.map(\.naturalKey).filter { !$0.isEmpty })
            selectedExerciseIDs = Set(
                allExercises
                    .filter { uuids.contains($0.uuid) || naturals.contains($0.naturalKey) }
                    .map(\.persistentModelID)
            )
        }
    }

    private func toggleExercise(_ exercise: Exercise) {
        let id = exercise.persistentModelID
        if selectedExerciseIDs.contains(id) { selectedExerciseIDs.remove(id) }
        else { selectedExerciseIDs.insert(id) }
    }

    private func save() {
        let picked = allExercises.filter { selectedExerciseIDs.contains($0.persistentModelID) }
        do {
            switch mode {
            case .create, .duplicate:
                _ = try TemplatesRepository.create(context: context, name: name, exercises: picked)
                let saved = try TemplatesRepository.findByName(context: context, name: name)
                if let saved {
                    onSaved(saved)
                    dismiss()
                }
            case .edit(let template):
                try TemplatesRepository.update(context: context, template: template, name: name, exercises: picked)
                onSaved(template)
                dismiss()
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
