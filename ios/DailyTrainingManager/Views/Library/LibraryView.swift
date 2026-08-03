import SwiftUI
import SwiftData

struct LibraryView: View {
    @State private var section: LibrarySection = .exercises

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("内容", selection: $section) {
                    ForEach(LibrarySection.allCases) { item in
                        Text(item.label).tag(item)
                    }
                }
                .pickerStyle(.segmented)
                .padding()

                switch section {
                case .exercises:
                    ExerciseLibraryView()
                case .templates:
                    TemplateLibraryView()
                }
            }
            .navigationTitle("动作库")
        }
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
    @Query(sort: \Category.sortOrder) private var categories: [Category]
    @State private var selectedCategory: Category?
    @State private var showNewCategory = false
    @State private var newCategoryName = ""
    @State private var errorMessage: String?

    var body: some View {
        HStack(spacing: 0) {
            List(selection: $selectedCategory) {
                ForEach(categories, id: \.persistentModelID) { category in
                    HStack {
                        if let emoji = category.emoji { Text(emoji) }
                        Text(category.name)
                    }
                    .tag(category as Category?)
                }
                .onMove(perform: moveCategories)
                .onDelete(perform: deleteCategories)
            }
            .frame(minWidth: 140, idealWidth: 160)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showNewCategory = true
                    } label: {
                        Image(systemName: "plus")
                    }
                }
            }

            if let selectedCategory {
                ExerciseListView(category: selectedCategory)
            } else {
                ContentUnavailableView("选择分类", systemImage: "folder")
            }
        }
        .onAppear {
            if selectedCategory == nil {
                selectedCategory = categories.first
            }
        }
        .onChange(of: categories) { _, cats in
            if let selectedCategory,
               !cats.contains(where: { $0.persistentModelID == selectedCategory.persistentModelID }) {
                self.selectedCategory = cats.first
            }
        }
        .alert("新建分类", isPresented: $showNewCategory) {
            TextField("分类名称", text: $newCategoryName)
            Button("创建") { createCategory() }
            Button("取消", role: .cancel) { newCategoryName = "" }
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

    private func createCategory() {
        do {
            try CategoriesRepository.create(context: context, name: newCategoryName)
            newCategoryName = ""
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func moveCategories(from source: IndexSet, to destination: Int) {
        var ordered = categories
        ordered.move(fromOffsets: source, toOffset: destination)
        do {
            try CategoriesRepository.reorder(context: context, categories: ordered)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteCategories(at offsets: IndexSet) {
        for index in offsets {
            let category = categories[index]
            do {
                try CategoriesRepository.delete(context: context, category: category)
            } catch {
                errorMessage = error.localizedDescription
            }
        }
    }
}

struct ExerciseListView: View {
    @Environment(\.modelContext) private var context
    let category: Category

    @State private var showNewExercise = false
    @State private var newName = ""
    @State private var newGroup = ""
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
                        VStack(alignment: .leading, spacing: 4) {
                            Text(exercise.name)
                            if let note = exercise.note, !note.isEmpty {
                                Text(note).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        .swipeActions {
                            Button("删除", role: .destructive) {
                                deleteExercise(exercise)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle(category.name)
        .toolbar {
            Button {
                showNewExercise = true
            } label: {
                Image(systemName: "plus")
            }
        }
        .alert("新建动作", isPresented: $showNewExercise) {
            TextField("动作名称", text: $newName)
            TextField("分组标签", text: $newGroup)
            Button("创建") { createExercise() }
            Button("取消", role: .cancel) {
                newName = ""
                newGroup = ""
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

    private func createExercise() {
        do {
            try ExercisesRepository.create(
                context: context,
                category: category,
                name: newName,
                groupLabel: newGroup.isEmpty ? "默认" : newGroup
            )
            newName = ""
            newGroup = ""
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteExercise(_ exercise: Exercise) {
        do {
            try ExercisesRepository.delete(context: context, exercise: exercise)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct TemplateLibraryView: View {
    @Environment(\.modelContext) private var context
    @State private var templates: [WorkoutTemplate] = []
    @State private var expanded: WorkoutTemplate?
    @State private var errorMessage: String?

    var body: some View {
        List(templates, id: \.persistentModelID) { template in
            DisclosureGroup(
                isExpanded: Binding(
                    get: { expanded?.persistentModelID == template.persistentModelID },
                    set: { expanded = $0 ? template : nil }
                )
            ) {
                ForEach(template.items, id: \.self) { item in
                    Text(item.nameSnapshot)
                        .font(.subheadline)
                }
            } label: {
                VStack(alignment: .leading) {
                    Text(template.name).font(.headline)
                    Text("\(template.items.count) 个动作")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .swipeActions {
                Button("删除", role: .destructive) {
                    deleteTemplate(template)
                }
            }
        }
        .overlay {
            if templates.isEmpty {
                ContentUnavailableView("暂无模板", systemImage: "doc.text")
            }
        }
        .onAppear(perform: reload)
    }

    private func reload() {
        do {
            templates = try TemplatesRepository.list(context: context)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteTemplate(_ template: WorkoutTemplate) {
        do {
            try TemplatesRepository.delete(context: context, template: template)
            reload()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
