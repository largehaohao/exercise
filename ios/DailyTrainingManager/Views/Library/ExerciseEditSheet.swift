import SwiftUI

struct ExerciseEditSheet: View {
    @Environment(\.dismiss) private var dismiss

    let title: String
    @Binding var name: String
    @Binding var groupLabel: String
    @Binding var note: String
    let onSave: () -> Void

    private var canSave: Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !groupLabel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("动作信息") {
                    TextField("动作名称", text: $name)
                    TextField("分组标签", text: $groupLabel)
                    TextField("备注（可选）", text: $note)
                }
                .listRowBackground(AppTheme.surface)
            }
            .scrollContentBackground(.hidden)
            .sportCanvas()
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .tint(AppTheme.teal)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        onSave()
                        dismiss()
                    }
                    .disabled(!canSave)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

struct CategoryRenameSheet: View {
    @Environment(\.dismiss) private var dismiss

    @Binding var name: String
    let onSave: () -> Void

    var body: some View {
        NavigationStack {
            Form {
                TextField("分类名称", text: $name)
                    .listRowBackground(AppTheme.surface)
            }
            .scrollContentBackground(.hidden)
            .sportCanvas()
            .navigationTitle("重命名分类")
            .navigationBarTitleDisplayMode(.inline)
            .tint(AppTheme.teal)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        onSave()
                        dismiss()
                    }
                    .disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
        .presentationDetents([.height(180)])
    }
}
