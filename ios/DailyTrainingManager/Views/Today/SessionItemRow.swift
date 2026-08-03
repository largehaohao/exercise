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
    @FocusState private var noteFocused: Bool

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            if selecting {
                Button {
                    guard !mutatingDisabled else { return }
                    onToggleSelect(!isSelected)
                } label: {
                    Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(isSelected ? Color.accentColor : .secondary)
                }
                .buttonStyle(.plain)
            } else {
                Button {
                    guard !mutatingDisabled else { return }
                    onToggleComplete(!item.completed)
                } label: {
                    Image(systemName: item.completed ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(item.completed ? .green : .secondary)
                }
                .buttonStyle(.plain)
            }

            VStack(alignment: .leading, spacing: 6) {
                Text(item.name)
                    .strikethrough(item.completed)
                    .foregroundStyle(item.completed ? .secondary : .primary)
                if !item.groupLabel.isEmpty {
                    Text(item.groupLabel)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                TextField("备注（组数/次数等）", text: $note)
                    .font(.caption)
                    .textFieldStyle(.roundedBorder)
                    .focused($noteFocused)
                    .disabled(mutatingDisabled)
                    .onSubmit { onNoteChange(note) }
                    .onChange(of: noteFocused) { _, focused in
                        if !focused { onNoteChange(note) }
                    }
            }
        }
        .padding(.vertical, 4)
        .onAppear { note = item.note ?? "" }
    }
}
