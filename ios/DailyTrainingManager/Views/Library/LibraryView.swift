import SwiftUI
import SwiftData

struct LibraryView: View {
    @State private var section: LibrarySection = .exercises

    var body: some View {
        VStack(spacing: 0) {
            Picker("内容", selection: $section) {
                ForEach(LibrarySection.allCases) { item in
                    Text(item.label).tag(item)
                }
            }
            .pickerStyle(.segmented)
            .tint(AppTheme.teal)
            .padding()

            switch section {
            case .exercises:
        NavigationStack {
                    ExerciseLibraryView()
                        .navigationTitle("动作库")
                }
            case .templates:
                TemplatePanelView()
            }
        }
        .sportCanvas()
    }
}

enum LibrarySection: String, CaseIterable, Identifiable {
    case exercises
    case templates

    var id: String { rawValue }

    var label: String {
        switch self {
        case .exercises: return "动作管理"
        case .templates: return "模板管理"
        }
    }
}

struct ExerciseLibraryView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppState.self) private var appState
    @Query(sort: \Category.sortOrder) private var categories: [Category]

    @State private var showNewCategory = false
    @State private var newCategoryName = ""
    @State private var renamingCategory: Category?
    @State private var renameValue = ""
    @State private var pendingDeleteCategory: Category?
    @State private var errorMessage: String?

    var body: some View {
        List {
                Section {
                    let totalEx = categories.reduce(0) { $0 + $1.exercises.count }
                    Text("\(categories.count) 个分类 · \(totalEx) 个动作")
                        .font(.caption.monospaced())
                        .foregroundStyle(AppTheme.muted)
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 4))
                }
                ForEach(categories, id: \.persistentModelID) { category in
                    NavigationLink {
                        ExerciseListView(category: category)
                    } label: {
                        HStack(spacing: 14) {
                            if let emoji = category.emoji {
                                Text(emoji).frame(width: 38, height: 38)
                                    .background(AppTheme.raised, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                            }
                            Text(category.name)
                            Spacer()
                            Text("\(category.exercises.count) 项")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .listRowBackground(AppTheme.surface)
                    .contextMenu {
                        Button("重命名") {
                            renamingCategory = category
                            renameValue = category.name
                        }
                        .disabled(appState.mutatingDisabled)
                        Button("删除", role: .destructive) {
                            requestDeleteCategory(category)
                        }
                        .disabled(appState.mutatingDisabled)
                    }
                }
                .onMove(perform: moveCategories)
            }
            .scrollContentBackground(.hidden)
            .sportCanvas()
            .navigationTitle("动作库")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        appState.toggleTheme()
                    } label: {
                        Image(systemName: appState.themeMode.toggleIcon)
                    }
                    .accessibilityLabel("切换\(appState.themeMode.toggleLabel)主题")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    EditButton()
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showNewCategory = true
                    } label: {
                        Image(systemName: "plus")
                    }
                    .accessibilityLabel("新建分类")
                    .disabled(appState.mutatingDisabled)
                }
            }
            .overlay {
                if categories.isEmpty {
                    ContentUnavailableView("暂无分类", systemImage: "folder")
                }
            }
        .alert("新建分类", isPresented: $showNewCategory) {
            TextField("分类名称", text: $newCategoryName)
            Button("创建") { createCategory() }
            Button("取消", role: .cancel) { newCategoryName = "" }
        }
        .sheet(item: $renamingCategory) { category in
            CategoryRenameSheet(name: $renameValue) {
                renameCategory(category)
            }
        }
        .confirmDialog(
            title: "删除分类",
            message: deleteCategoryMessage,
            confirmLabel: "删除",
            isPresented: Binding(
                get: { pendingDeleteCategory != nil },
                set: { if !$0 { pendingDeleteCategory = nil } }
            ),
            role: .destructive
        ) {
            if let category = pendingDeleteCategory {
                confirmDeleteCategory(category)
                pendingDeleteCategory = nil
            }
        }
        .alert("操作失败", isPresented: errorBinding) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private var errorBinding: Binding<Bool> {
        Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
    }

    private var deleteCategoryMessage: String {
        guard let category = pendingDeleteCategory else { return "" }
        if category.exercises.isEmpty {
            return "确定删除分类「\(category.name)」？"
        }
        return "分类「\(category.name)」下仍有 \(category.exercises.count) 个动作，删除后不可恢复。是否继续？"
    }

    private func createCategory() {
        guard !appState.mutatingDisabled else { return }
        do {
            try CategoriesRepository.create(context: context, name: newCategoryName)
            newCategoryName = ""
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func renameCategory(_ category: Category) {
        guard !appState.mutatingDisabled else { return }
        do {
            try CategoriesRepository.rename(context: context, category: category, name: renameValue)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func requestDeleteCategory(_ category: Category) {
        pendingDeleteCategory = category
    }

    private func confirmDeleteCategory(_ category: Category) {
        guard !appState.mutatingDisabled else { return }
        do {
            try CategoriesRepository.delete(context: context, category: category)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func moveCategories(from source: IndexSet, to destination: Int) {
        guard !appState.mutatingDisabled else { return }
        var ordered = categories
        ordered.move(fromOffsets: source, toOffset: destination)
        do {
            try CategoriesRepository.reorder(context: context, categories: ordered)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

extension Category: Identifiable {
    public var id: PersistentIdentifier { persistentModelID }
}

struct ExerciseListView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppState.self) private var appState
    let category: Category

    @State private var showNewExercise = false
    @State private var editingExercise: Exercise?
    @State private var editName = ""
    @State private var editGroup = ""
    @State private var editNote = ""
    @State private var newName = ""
    @State private var newGroup = ""
    @State private var newNote = ""
    @State private var pendingDeleteExercise: Exercise?
    @State private var errorMessage: String?

    private var exercises: [Exercise] {
        ExercisesRepository.listByCategory(category: category)
    }

    private var grouped: [(label: String, items: [Exercise])] {
        var groups: [(String, [Exercise])] = []
        var current = ""
        var bucket: [Exercise] = []
        for exercise in exercises {
            if exercise.groupLabel != current {
                if !bucket.isEmpty { groups.append((current, bucket)) }
                current = exercise.groupLabel
                bucket = [exercise]
            } else {
                bucket.append(exercise)
            }
        }
        if !bucket.isEmpty { groups.append((current, bucket)) }
        return groups
    }

    var body: some View {
        List {
            ForEach(grouped, id: \.label) { group in
                Section(group.label) {
                    ForEach(group.items, id: \.persistentModelID) { exercise in
                        Button {
                            startEdit(exercise)
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(exercise.name)
                                    .foregroundStyle(.primary)
                                if let note = exercise.note, !note.isEmpty {
                                    Text(note).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                        .disabled(appState.mutatingDisabled)
                        .listRowBackground(AppTheme.surface)
                        .swipeActions(edge: .leading) {
                            Button {
                                quickAddToToday(exercise)
                            } label: {
                                Label("加入今日", systemImage: "plus")
                            }
                            .tint(AppTheme.teal)
                        }
                        .swipeActions {
                            Button("编辑") { startEdit(exercise) }
                            Button("删除", role: .destructive) {
                                pendingDeleteExercise = exercise
                            }
                        }
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .sportCanvas()
        .navigationTitle(category.name)
        .toolbar {
            Button {
                showNewExercise = true
            } label: {
                Image(systemName: "plus")
            }
            .accessibilityLabel("新建动作")
            .disabled(appState.mutatingDisabled)
        }
        .overlay {
            if exercises.isEmpty {
                ContentUnavailableView("暂无动作", systemImage: "figure.strengthtraining.traditional", description: Text("点击 + 添加第一个动作"))
            }
        }
        .sheet(isPresented: $showNewExercise) {
            ExerciseEditSheet(
                title: "新建动作",
                name: $newName,
                groupLabel: $newGroup,
                note: $newNote,
                onSave: createExercise
            )
        }
        .sheet(item: $editingExercise) { exercise in
            ExerciseEditSheet(
                title: "编辑动作",
                name: $editName,
                groupLabel: $editGroup,
                note: $editNote,
                onSave: { saveEdit(exercise) }
            )
        }
        .confirmDialog(
            title: "删除动作",
            message: "删除「\(pendingDeleteExercise?.name ?? "")」？",
            confirmLabel: "删除",
            isPresented: Binding(
                get: { pendingDeleteExercise != nil },
                set: { if !$0 { pendingDeleteExercise = nil } }
            ),
            role: .destructive
        ) {
            if let exercise = pendingDeleteExercise {
                deleteExercise(exercise)
                pendingDeleteExercise = nil
            }
        }
        .alert("操作失败", isPresented: errorBinding) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private var errorBinding: Binding<Bool> {
        Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
    }

    private func startEdit(_ exercise: Exercise) {
        guard !appState.mutatingDisabled else { return }
        editingExercise = exercise
        editName = exercise.name
        editGroup = exercise.groupLabel
        editNote = exercise.note ?? ""
    }

    private func createExercise() {
        guard !appState.mutatingDisabled else { return }
        do {
            try ExercisesRepository.create(
                context: context,
                category: category,
                name: newName,
                groupLabel: newGroup.isEmpty ? "默认" : newGroup,
                note: newNote.nilIfEmpty
            )
            newName = ""
            newGroup = ""
            newNote = ""
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveEdit(_ exercise: Exercise) {
        guard !appState.mutatingDisabled else { return }
        do {
            try ExercisesRepository.update(
                context: context,
                exercise: exercise,
                name: editName,
                groupLabel: editGroup,
                note: editNote.nilIfEmpty
            )
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func quickAddToToday(_ exercise: Exercise) {
        guard !appState.mutatingDisabled else { return }
        do {
            let today = DateFormatting.todayYmd()
            let session = try SessionsRepository.getOrCreate(context: context, date: today)
            _ = try SessionsRepository.addExercises(context: context, session: session, exercises: [exercise])
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteExercise(_ exercise: Exercise) {
        guard !appState.mutatingDisabled else { return }
        do {
            try ExercisesRepository.delete(context: context, exercise: exercise)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

extension Exercise: Identifiable {
    public var id: PersistentIdentifier { persistentModelID }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
