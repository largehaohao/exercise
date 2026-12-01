import SwiftUI
import SwiftData

struct CopyTemplateSheet: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Environment(AppState.self) private var appState

    let date: String
    let session: TrainingSession
    let hasItems: Bool
    let onApplied: () -> Void

    @State private var tab: CopyTab = .copy
    @State private var mode: ApplyMode = .append
    @State private var sourceDate = Date()
    // @Query keeps the list live, so deleting a template updates the sheet
    // without a manual refetch (which previously left stale rows on screen).
    @Query(sort: \WorkoutTemplate.createdAt, order: .reverse)
    private var templates: [WorkoutTemplate]
    @State private var selectedTemplate: WorkoutTemplate?
    @State private var templateName = ""
    @State private var notice: String?
    @State private var confirmOverwrite = false
    @State private var pendingAction: CopyTab?
    @State private var pendingDelete: WorkoutTemplate?
    @State private var errorMessage: String?
    /// Read-only copy of the source day, so the preview can name what the
    /// action will write before it writes anything.
    @State private var sourceItems: [SessionItem] = []

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                Picker("模式", selection: $tab) {
                    ForEach(CopyTab.allCases) { item in
                        Text(item.label).tag(item)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)

                // 写入方式 only steers the two writes that touch a day; the
                // 存模板 tab saves a template by name and ignores the mode.
                if tab != .save {
                    Picker("写入方式", selection: $mode) {
                        ForEach(ApplyMode.allCases) { item in
                            Text(item.label).tag(item)
                        }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal)
                }

                switch tab {
                case .copy:
                    DatePicker("复制自", selection: $sourceDate, displayedComponents: .date)
                        .datePickerStyle(.graphical)
                        .padding(.horizontal)
                    if let preview {
                        previewPanel(preview)
                            .padding(.horizontal)
                    }
                    Button(preview.map { "复制 \($0.added) 项" } ?? "复制该训练日") { request(.copy) }
                        .buttonStyle(.borderedProminent)
                        .foregroundStyle(AppTheme.onAccent)
                        .disabled((preview?.added ?? 0) == 0 || appState.mutatingDisabled)
                case .apply where templates.isEmpty:
                    ContentUnavailableView {
                        Label("还没有模板", systemImage: "square.stack.3d.up.slash")
                    } description: {
                        Text("在「保存为模板」中把今天的训练存为模板后，就能在这里套用。")
                    }
                case .apply:
                    List(templates, id: \.persistentModelID) { template in
                        Button {
                            selectedTemplate = template
                        } label: {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(template.name)
                                    Text("\(template.items.count) 个动作")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                if selectedTemplate?.persistentModelID == template.persistentModelID {
                                    Image(systemName: "checkmark")
                                }
                            }
                        }
                        .swipeActions {
                            Button("删除", role: .destructive) {
                                pendingDelete = template
                            }
                        }
                    }
                    if let preview {
                        previewPanel(preview)
                            .padding(.horizontal)
                    }
                    Button(preview.map { "套用 \($0.added) 项" } ?? "套用模板") { request(.apply) }
                        .buttonStyle(.borderedProminent)
                        .foregroundStyle(AppTheme.onAccent)
                        .disabled((preview?.added ?? 0) == 0 || appState.mutatingDisabled)
                case .save:
                    TextField("模板名称", text: $templateName)
                        .textFieldStyle(.roundedBorder)
                        .padding(.horizontal)
                    Button("保存当前日为模板") { saveTemplate() }
                        .buttonStyle(.borderedProminent)
                        .foregroundStyle(AppTheme.onAccent)
                        .disabled(templateName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || appState.mutatingDisabled)
                }

                if let notice {
                    Text(notice)
                        .font(.footnote)
                        .foregroundStyle(.orange)
                        .padding(.horizontal)
                }

                Spacer()
            }
            .navigationTitle("复制 / 模板")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
            }
        }
        .onAppear(perform: loadSource)
        .onChange(of: sourceDate) { _, _ in loadSource() }
        .confirmDialog(
            title: "覆盖今日列表？",
            message: "目标日已有动作，覆盖将清空后写入。",
            confirmLabel: "覆盖",
            isPresented: $confirmOverwrite,
            role: .destructive
        ) {
            performPending()
        }
        .confirmDialog(
            title: "删除模板",
            message: "确定删除「\(pendingDelete?.name ?? "")」？",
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
        .alert("操作失败", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("好") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private func loadSource() {
        let source = DateFormatting.ymd(from: sourceDate)
        sourceItems = (try? SessionsRepository.items(context: context, date: source)) ?? []
    }

    /// Identity set of the target day, using the same match the write dedupes on.
    /// Exercise ids still in the library. Reading `uuid` off a row whose
    /// exercise was deleted traps, so links are resolved through this set.
    private var liveExerciseIDs: Set<PersistentIdentifier> {
        ExerciseLinks.liveIDs(in: context)
    }

    private var targetKeys: Set<String> {
        let live = liveExerciseIDs
        return Set(SessionsRepository.listItems(session: session).map {
            TemplatesRepository.matchKey(
                exerciseUUID: ExerciseLinks.exercise(for: $0, live: live)?.uuid,
                name: $0.name
            )
        })
    }

    private var preview: CopyPreview? {
        let live = liveExerciseIDs
        let targetCount = SessionsRepository.listItems(session: session).count
        switch tab {
        case .copy:
            let entries = sourceItems.enumerated().map { index, item in
                CopyPreviewEntry(
                    index: index,
                    name: item.name,
                    existing: targetKeys.contains(
                        TemplatesRepository.matchKey(
                            exerciseUUID: ExerciseLinks.exercise(for: item, live: live)?.uuid,
                            name: item.name
                        )
                    )
                )
            }
            return CopyPreview(
                source: "复制自 \(DateFormatting.formatYmdLong(DateFormatting.ymd(from: sourceDate)))",
                entries: entries,
                overwrite: mode == .overwrite,
                targetCount: targetCount
            )
        case .apply:
            guard let template = selectedTemplate else { return nil }
            let entries = template.items.enumerated().map { index, snapshot in
                CopyPreviewEntry(
                    index: index,
                    name: snapshot.nameSnapshot,
                    existing: targetKeys.contains(TemplatesRepository.matchKey(
                        exerciseUUID: snapshot.exerciseUUID.isEmpty ? nil : snapshot.exerciseUUID,
                        name: snapshot.nameSnapshot
                    ))
                )
            }
            return CopyPreview(
                source: "模板「\(template.name)」",
                entries: entries,
                overwrite: mode == .overwrite,
                targetCount: targetCount
            )
        case .save:
            return nil
        }
    }

    /// The counts the confirm button names are the counts the day will gain,
    /// not the counts the source happens to hold.
    private func previewPanel(_ preview: CopyPreview) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(preview.source) · \(preview.total) 项")
                .font(.subheadline.weight(.medium))
            Text(preview.summary)
                .font(.caption)
                .foregroundStyle(AppTheme.muted)
            if !preview.entries.isEmpty {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), alignment: .leading), count: 2), spacing: 6) {
                    ForEach(preview.entries) { entry in
                        HStack(spacing: 6) {
                            Image(systemName: entry.existing ? "checkmark" : "plus")
                                .font(.caption)
                                .foregroundStyle(entry.existing ? AppTheme.muted : AppTheme.teal)
                            Text(entry.name)
                                .font(.caption)
                                .foregroundStyle(entry.existing ? AppTheme.muted : AppTheme.ink)
                                .strikethrough(entry.existing)
                                .lineLimit(1)
                        }
                    }
                }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.raised, in: RoundedRectangle(cornerRadius: AppTheme.cardRadius))
        .overlay {
            RoundedRectangle(cornerRadius: AppTheme.cardRadius)
                .stroke(AppTheme.border, lineWidth: 1)
        }
        .accessibilityElement(children: .combine)
    }

    private func request(_ action: CopyTab) {
        guard !appState.mutatingDisabled else { return }
        if mode == .overwrite && hasItems {
            pendingAction = action
            confirmOverwrite = true
        } else {
            pendingAction = action
            performPending()
        }
    }

    private func performPending() {
        guard let action = pendingAction else { return }
        pendingAction = nil
        switch action {
        case .copy:
            copyDay()
        case .apply:
            applyTemplate()
        case .save:
            saveTemplate()
        }
    }

    private func copyDay() {
        let source = DateFormatting.ymd(from: sourceDate)
        do {
            _ = try TemplatesRepository.copySessionToDate(
                context: context,
                sourceDate: source,
                targetDate: date,
                mode: mode
            )
            onApplied()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func applyTemplate() {
        guard let template = selectedTemplate else { return }
        do {
            let result = try TemplatesRepository.applyTemplate(
                context: context,
                template: template,
                targetDate: date,
                mode: mode
            )
            notice = result.notice
            onApplied()
            if result.notice == nil { dismiss() }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveTemplate() {
        guard !appState.mutatingDisabled else { return }
        do {
            if let existing = try TemplatesRepository.findByName(context: context, name: templateName) {
                try TemplatesRepository.saveSessionAsTemplate(
                    context: context,
                    session: session,
                    name: templateName,
                    overwrite: true
                )
                _ = existing
            } else {
                try TemplatesRepository.saveSessionAsTemplate(
                    context: context,
                    session: session,
                    name: templateName
                )
            }
            tab = .apply
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteTemplate(_ template: WorkoutTemplate) {
        do {
            try TemplatesRepository.delete(context: context, template: template)
            if selectedTemplate?.persistentModelID == template.persistentModelID {
                selectedTemplate = nil
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct CopyPreviewEntry: Identifiable {
    let index: Int
    var id: Int { index }
    let name: String
    let existing: Bool
}

struct CopyPreview {
    let source: String
    let entries: [CopyPreviewEntry]
    let overwrite: Bool
    let targetCount: Int

    var total: Int { entries.count }
    var existing: Int { overwrite ? 0 : entries.filter(\.existing).count }
    var added: Int { overwrite ? total : total - existing }

    var summary: String {
        if total == 0 { return "这一天没有可复制的动作" }
        if overwrite { return targetCount > 0 ? "覆盖将清空现有 \(targetCount) 项，写入 \(total) 项" : "写入 \(total) 项" }
        if existing == 0 { return "将新增 \(total) 项" }
        if added == 0 { return "这一天已有全部 \(existing) 项，不会重复添加" }
        return "已存在 \(existing) 项将自动跳过 · 将新增 \(added) 项"
    }
}

enum CopyTab: String, CaseIterable, Identifiable {
    case copy
    case apply
    case save

    var id: String { rawValue }

    var label: String {
        switch self {
        case .copy: return "复制日"
        case .apply: return "套模板"
        case .save: return "存模板"
        }
    }
}
