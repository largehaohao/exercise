import SwiftUI
import SwiftData

struct AddFromLibrarySheet: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(AppState.self) private var appState

    let session: TrainingSession
    let existingExerciseIDs: Set<PersistentIdentifier>
    let onAdded: () -> Void

    @State private var categories: [Category] = []
    @State private var selectedCategory: Category?
    @State private var exercises: [Exercise] = []
    @State private var selectedIDs = Set<PersistentIdentifier>()
    @State private var search = ""
    @State private var errorMessage: String?

    private var filteredExercises: [Exercise] {
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !query.isEmpty else { return exercises }
        return exercises.filter {
            $0.name.lowercased().contains(query) || $0.groupLabel.lowercased().contains(query)
        }
    }

    private var grouped: [(label: String, items: [Exercise])] {
        ExerciseGrouping.byLabel(filteredExercises)
    }

    private var selectableIDs: [PersistentIdentifier] {
        filteredExercises
            .filter { !existingExerciseIDs.contains($0.persistentModelID) }
            .map(\.persistentModelID)
    }

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(selectedCategory?.name ?? "选择分类")
                .toolbar { sheetToolbar }
        }
        // `.task` runs on every presentation of the sheet; `.onAppear` on the
        // NavigationStack's wrapper could miss a re-presentation and leave the
        // list empty with no way to recover.
        .task { loadCategories() }
        .alert("操作失败", isPresented: errorBinding) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    @ViewBuilder
    private var content: some View {
        if selectedCategory == nil {
            categoryList
        } else {
            exerciseList
        }
    }

    @ViewBuilder
    private var categoryList: some View {
        if categories.isEmpty {
            // Never render a silently blank sheet: say what happened and give
            // the user a way to retry.
            ContentUnavailableView {
                Label("动作库为空", systemImage: "tray")
            } description: {
                Text("没有读取到任何分类。请重试，或到「动作库」查看。")
            } actions: {
                Button("重新加载") { loadCategories() }
            }
        } else {
            List(categories, id: \.persistentModelID) { category in
                Button {
                    selectedCategory = category
                    loadExercises(for: category)
                } label: {
                    CategoryPickerRow(category: category)
                }
                .listRowBackground(AppTheme.surface)
            }
            .scrollContentBackground(.hidden)
            .sportCanvas()
        }
    }

    private var exerciseList: some View {
        List {
            ForEach(grouped, id: \.label) { group in
                let groupSelectable = group.items
                    .filter { !existingExerciseIDs.contains($0.persistentModelID) }
                    .map(\.persistentModelID)
                let groupAllSelected = !groupSelectable.isEmpty && groupSelectable.allSatisfy { selectedIDs.contains($0) }
                Section {
                    ForEach(group.items, id: \.persistentModelID) { exercise in
                        ExercisePickerRow(
                            exercise: exercise,
                            isSelected: selectedIDs.contains(exercise.persistentModelID),
                            isDisabled: existingExerciseIDs.contains(exercise.persistentModelID),
                            onToggle: { toggle(exercise) }
                        )
                        .listRowBackground(AppTheme.surface)
                    }
                } header: {
                    HStack {
                        Text(group.label)
                        Spacer()
                        if !groupSelectable.isEmpty {
                            Button(groupAllSelected ? "取消本组" : "本组全选") {
                                if groupAllSelected {
                                    for id in groupSelectable { selectedIDs.remove(id) }
                                } else {
                                    for id in groupSelectable { selectedIDs.insert(id) }
                                }
                            }
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(AppTheme.teal)
                            .disabled(appState.mutatingDisabled)
                        }
                    }
                }
            }
            if hiddenSelectionCount > 0 {
                Text("已选择 \(selectedIDs.count) 个动作，其中 \(hiddenSelectionCount) 个不在当前搜索结果里")
                    .font(.caption)
                    .foregroundStyle(AppTheme.muted)
                    .listRowBackground(Color.clear)
            }
        }
        .scrollContentBackground(.hidden)
        .sportCanvas()
        .searchable(text: $search, prompt: "搜索动作")
        .toolbar { exerciseToolbar }
    }

    @ToolbarContentBuilder
    private var sheetToolbar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button("关闭") { dismiss() }
        }
        if selectedCategory != nil {
            ToolbarItem(placement: .confirmationAction) {
                Button("添加 (\(selectedIDs.count))") { addSelected() }
                    .disabled(selectedIDs.isEmpty || appState.mutatingDisabled)
            }
        }
    }

    @ToolbarContentBuilder
    private var exerciseToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button("返回", action: resetCategorySelection)
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button(selectAllTitle) { toggleSelectAll() }
                .disabled(selectableIDs.isEmpty || appState.mutatingDisabled)
        }
    }

    private var selectAllTitle: String {
        LibrarySelectionRules.title(selected: selectedIDs, visible: selectableIDs)
    }

    /// Picks the current search hides, so the add button count is never read
    /// as "the rows on screen".
    private var hiddenSelectionCount: Int {
        LibrarySelectionRules.hiddenSelectionCount(selected: selectedIDs, visible: selectableIDs)
    }

    private var errorBinding: Binding<Bool> {
        Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
    }

    private func resetCategorySelection() {
        selectedCategory = nil
        exercises = []
        selectedIDs.removeAll()
        search = ""
    }

    private func toggleSelectAll() {
        selectedIDs = LibrarySelectionRules.toggled(selected: selectedIDs, visible: selectableIDs)
    }

    private func loadCategories() {
        do {
            categories = try CategoriesRepository.list(context: context)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func loadExercises(for category: Category) {
        exercises = ExercisesRepository.listByCategory(category: category)
        selectedIDs.removeAll()
    }

    private func toggle(_ exercise: Exercise) {
        let id = exercise.persistentModelID
        if selectedIDs.contains(id) { selectedIDs.remove(id) }
        else { selectedIDs.insert(id) }
    }

    private func addSelected() {
        guard !appState.mutatingDisabled else { return }
        let picked = exercises.filter { selectedIDs.contains($0.persistentModelID) }
        do {
            _ = try SessionsRepository.addExercises(context: context, session: session, exercises: picked)
            onAdded()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct CategoryPickerRow: View {
    let category: Category

    var body: some View {
        HStack {
            if let emoji = category.emoji { Text(emoji) }
            Text(category.name)
            Spacer()
            Text("\(category.exercises.count)")
                .foregroundStyle(.secondary)
        }
    }
}

private struct ExercisePickerRow: View {
    let exercise: Exercise
    let isSelected: Bool
    let isDisabled: Bool
    let onToggle: () -> Void

    var body: some View {
        Button(action: onToggle) {
            HStack {
                Image(systemName: isSelected ? "checkmark.square.fill" : "square")
                    .foregroundStyle(isDisabled ? AnyShapeStyle(.tertiary) : AnyShapeStyle(Color.accentColor))
                Text(exercise.name)
                if isDisabled {
                    Spacer()
                    Text("已添加")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .disabled(isDisabled)
    }
}

private enum ExerciseGrouping {
    static func byLabel(_ exercises: [Exercise]) -> [(label: String, items: [Exercise])] {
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
}
