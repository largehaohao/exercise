import SwiftUI

/// How a completed row sits against its neighbours, so a finished run reads
/// as one block instead of a stack of separate pills.
enum CompletedRun: Equatable {
    case none, single, start, middle, end

    static func edge(completed: Bool, previous: Bool, next: Bool) -> CompletedRun {
        guard completed else { return .none }
        switch (previous, next) {
        case (false, false): return .single
        case (false, true): return .start
        case (true, true): return .middle
        case (true, false): return .end
        }
    }

    fileprivate var shape: UnevenRoundedRectangle {
        let radius: CGFloat = AppTheme.cardRadius
        switch self {
        case .none, .single:
            return UnevenRoundedRectangle(cornerRadii: .init(topLeading: radius, bottomLeading: radius, bottomTrailing: radius, topTrailing: radius), style: .continuous)
        case .start:
            return UnevenRoundedRectangle(cornerRadii: .init(topLeading: radius, bottomLeading: 0, bottomTrailing: 0, topTrailing: radius), style: .continuous)
        case .middle:
            return UnevenRoundedRectangle(cornerRadii: .init(), style: .continuous)
        case .end:
            return UnevenRoundedRectangle(cornerRadii: .init(topLeading: 0, bottomLeading: radius, bottomTrailing: radius, topTrailing: 0), style: .continuous)
        }
    }
}

struct SessionItemRow: View {
    let item: SessionItem
    let selecting: Bool
    var mutatingDisabled: Bool = false
    let isSelected: Bool
    var completedRun: CompletedRun = .none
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
                    CompletionMark(checked: item.completed)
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
                        .font(.caption2.monospaced())
                        .foregroundStyle(AppTheme.muted)
                }
                TextField("备注", text: $note)
                    .font(.subheadline)
                    .textFieldStyle(.plain)
                    .padding(.horizontal, 12)
                    .frame(minHeight: 44)
                    .background(AppTheme.raised, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                    .overlay {
                        RoundedRectangle(cornerRadius: AppTheme.inputRadius)
                            .stroke(noteFocused ? AppTheme.teal : AppTheme.border, lineWidth: 1)
                    }
                    .accessibilityLabel("\(item.name) 备注")
                    .focused($noteFocused)
                    .disabled(mutatingDisabled)
                    .submitLabel(.done)
                    .overlay(alignment: .trailing) {
                        HStack(spacing: 6) {
                            if savedCue {
                                Text("已保存")
                                    .font(.caption2.monospaced())
                                    .foregroundStyle(AppTheme.teal)
                            }
                            if noteFocused && !note.isEmpty && !mutatingDisabled {
                                Button {
                                    note = ""
                                    commit()
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .font(.caption)
                                        .foregroundStyle(AppTheme.muted)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("清空备注")
                            }
                        }
                        .padding(.trailing, 10)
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
                if noteFocused && !mutatingDisabled {
                    HStack(spacing: 6) {
                        ForEach(["3×10", "3×12", "4×8", "3×30s"], id: \.self) { preset in
                            Button(preset) {
                                note = preset
                                commit()
                                noteFocused = false
                            }
                            .font(.caption2.monospaced().weight(.semibold))
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .foregroundStyle(AppTheme.ink)
                            .background(AppTheme.raised, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                            .overlay(RoundedRectangle(cornerRadius: AppTheme.inputRadius).stroke(AppTheme.border, lineWidth: 1))
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        }
        .padding(.vertical, 8)
        .listRowBackground(rowBackground)
        .listRowSeparator(item.completed ? .hidden : .automatic)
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

    private var rowBackground: some View {
        let run = selecting ? CompletedRun.none : completedRun
        return ZStack(alignment: .leading) {
            run.shape
                .fill(run == .none ? AppTheme.surface : AppTheme.tealSoft)
            if run != .none {
                Rectangle()
                    .fill(AppTheme.teal)
                    .frame(width: 3)
            }
        }
    }
}

/// Raised square that fills accent with dark-ink tick. The 44pt frame is the
/// tap target; the mark itself stays a compact control.
private struct CompletionMark: View {
    let checked: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 3, style: .continuous)
                .fill(checked ? AppTheme.teal : Color.clear)
            RoundedRectangle(cornerRadius: 3, style: .continuous)
                .stroke(checked ? AppTheme.teal : AppTheme.borderStrong.opacity(0.65), lineWidth: 1.5)
            if checked {
                Image(systemName: "checkmark")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(AppTheme.onAccent)
                    .transition(reduceMotion ? .identity : .scale.combined(with: .opacity))
            }
        }
        .frame(width: 22, height: 22)
        .frame(width: 44, height: 44)
        .animation(reduceMotion ? nil : .snappy(duration: 0.22), value: checked)
    }
}
