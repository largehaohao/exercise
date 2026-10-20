import SwiftUI

struct SessionItemRow: View {
    let item: SessionItem
    let selecting: Bool
    var mutatingDisabled: Bool = false
    let isSelected: Bool
    let onToggleSelect: (Bool) -> Void
    let onToggleComplete: (Bool) -> Void
    let onNoteChange: (String) -> Void

    @State private var note: String = ""
    @State private var debounceTask: Task<Void, Never>?
    @State private var cueTask: Task<Void, Never>?
    @State private var savedCue = false
    @FocusState private var noteFocused: Bool

    /// Autosave is silent, so the row marks the save itself: the writer needs
    /// to see that the text landed without a toast stealing the row.
    private func commit() {
        guard !mutatingDisabled else { return }
        guard note != (item.note ?? "") else { return }
        onNoteChange(note)
        savedCue = true
        if UIAccessibility.isVoiceOverRunning {
            UIAccessibility.post(notification: .announcement, argument: "已保存")
        }
        cueTask?.cancel()
        cueTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(1.6))
            guard !Task.isCancelled else { return }
            savedCue = false
        }
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            if selecting {
                Button {
                    guard !mutatingDisabled else { return }
                    onToggleSelect(!isSelected)
                } label: {
                    Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(isSelected ? Color.accentColor : .secondary)
                        .imageScale(.large)
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("选择 \(item.name)")
                .accessibilityAddTraits(isSelected ? [.isSelected] : [])
            } else {
                Button {
                    guard !mutatingDisabled else { return }
                    onToggleComplete(!item.completed)
                } label: {
                    Image(systemName: item.completed ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(item.completed ? AppTheme.teal : AppTheme.muted)
                        .imageScale(.large)
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("完成 \(item.name)")
                .accessibilityValue(item.completed ? "已完成" : "未完成")
                .accessibilityAddTraits(.isToggle)
            }

            VStack(alignment: .leading, spacing: 6) {
                Text(item.name)
                    .font(.body.weight(.medium))
                    .strikethrough(item.completed)
                    .foregroundStyle(item.completed ? .secondary : .primary)
                if !item.groupLabel.isEmpty {
                    Text(item.groupLabel)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                TextField("备注（组数/次数等）", text: $note)
                    .font(.subheadline)
                    .textFieldStyle(.plain)
                    .padding(.horizontal, 12)
                    .frame(minHeight: 44)
                    .background(AppTheme.raised, in: RoundedRectangle(cornerRadius: 10))
                    .accessibilityLabel("\(item.name) 备注")
                    .focused($noteFocused)
                    .disabled(mutatingDisabled)
                    .submitLabel(.done)
                    .overlay(alignment: .trailing) {
                        if savedCue {
                            Text("已保存")
                                .font(.caption)
                                .foregroundStyle(AppTheme.teal)
                                .padding(.trailing, 12)
                        }
                    }
                    .onSubmit {
                        commit()
                        noteFocused = false
                    }
                    .onChange(of: noteFocused) { _, focused in
                        if !focused { commit() }
                    }
                    // Debounced autosave mirrors the web client, so an edit is
                    // not lost when the row scrolls away before losing focus.
                    .onChange(of: note) { _, _ in
                        debounceTask?.cancel()
                        debounceTask = Task { @MainActor in
                            try? await Task.sleep(for: .milliseconds(400))
                            guard !Task.isCancelled else { return }
                            commit()
                        }
                    }
            }
        }
        .padding(.vertical, 8)
        .listRowBackground(item.completed ? AppTheme.tealSoft : AppTheme.surface)
        // `.task(id:)` re-runs when a recycled row is bound to a different
        // item, which `.onAppear` does not — that showed a stale note from
        // another exercise.
        .task(id: item.persistentModelID) {
            note = item.note ?? ""
        }
        .onDisappear {
            debounceTask?.cancel()
            cueTask?.cancel()
            commit()
        }
    }
}
