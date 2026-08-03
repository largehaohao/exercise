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
        var groups: [(String, [Exercise])] = []
        var current = ""
        var bucket: [Exercise] = []
        for exercise in filteredExercises {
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

    private var selectableIDs: [PersistentIdentifier] {
        filteredExercises
            .filter { !existingExerciseIDs.contains($0.persistentModelID) }
            .map(\.persistentModelID)
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if selectedCategory == nil {
                    List(categories, id: \.persistentModelID) { category in
                        Button {
                            selectedCategory = category
                            loadExercises(for: category)
                        } label: {
                            HStack {
                                if let emoji = category.emoji { Text(emoji) }
                                Text(category.name)
                                Spacer()
                                Text("\(category.exercises.count)")
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                } else {
                    List {
                        ForEach(grouped, id: \.label) { group in
                            Section(group.label) {
                                ForEach(group.items, id: \.persistentModelID) { exercise in
                                    let disabled = existingExerciseIDs.contains(exercise.persistentModelID)
                                    Button {
                                        guard !disabled else { return }
                                        toggle(exercise)
                                    } label: {
                                        HStack {
                                            Image(systemName: selectedIDs.contains(exercise.persistentModelID) ? "checkmark.square.fill" : "square")
                                                .foregroundStyle(disabled ? .tertiary : .accent)
                                            Text(exercise.name)
                                            if disabled {
                                                Spacer()
                                                Text("已添加").font(.caption).foregroundStyle(.secondary)
                                            }
                                        }
                                    }
                                    .disabled(disabled)
                                }
                            }
                        }
                    }
                    .searchable(text: $search, prompt: "搜索动作")
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) {
                            Button("返回") {
                                selectedCategory = nil
                                exercises = []
                                selectedIDs.removeAll()
                                search = ""
                            }
                        }
                        ToolbarItem(placement: .topBarTrailing) {
                            Button(selectedIDs.count == selectableIDs.count && !selectableIDs.isEmpty ? "取消全选" : "全选") {
                                if selectedIDs.count == selectableIDs.count {
                                    selectedIDs.removeAll()
                                } else {
                                    selectedIDs = Set(selectableIDs)
                                }
                            }
                            .disabled(selectableIDs.isEmpty)
                        }
                    }
                }
            }
            .navigationTitle(selectedCategory?.name ?? "选择分类")
            .toolbar {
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
        }
        .onAppear(perform: loadCategories)
        .alert("操作失败", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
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
