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

                Picker("写入方式", selection: $mode) {
                    ForEach(ApplyMode.allCases) { item in
                        Text(item.label).tag(item)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)

                switch tab {
                case .copy:
                    DatePicker("复制自", selection: $sourceDate, displayedComponents: .date)
                        .datePickerStyle(.graphical)
                        .padding(.horizontal)
                    Button("复制该训练日") { request(.copy) }
                        .buttonStyle(.borderedProminent)
                        .foregroundStyle(AppTheme.onAccent)
                        .disabled(appState.mutatingDisabled)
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
                    Button("套用模板") { request(.apply) }
                        .buttonStyle(.borderedProminent)
                        .foregroundStyle(AppTheme.onAccent)
                        .disabled(selectedTemplate == nil || appState.mutatingDisabled)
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
