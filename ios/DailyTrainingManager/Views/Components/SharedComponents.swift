import SwiftUI

struct ConfirmDialogModifier: ViewModifier {
    let title: String
    let message: String
    let confirmLabel: String
    let isPresented: Binding<Bool>
    let role: ButtonRole?
    let onConfirm: () -> Void

    func body(content: Content) -> some View {
        content.confirmationDialog(title, isPresented: isPresented, titleVisibility: .visible) {
            Button(confirmLabel, role: role) { onConfirm() }
            Button("取消", role: .cancel) {}
        } message: {
            Text(message)
        }
    }
}

extension View {
    func confirmDialog(
        title: String,
        message: String,
        confirmLabel: String = "确认",
        isPresented: Binding<Bool>,
        role: ButtonRole? = nil,
        onConfirm: @escaping () -> Void
    ) -> some View {
        modifier(
            ConfirmDialogModifier(
                title: title,
                message: message,
                confirmLabel: confirmLabel,
                isPresented: isPresented,
                role: role,
                onConfirm: onConfirm
            )
        )
    }
}

struct ProgressBar: View {
    let rate: Double

    private var clamped: Double { min(max(rate, 0), 1) }

    var body: some View {
        // A plain GeometryReader here forced an extra layout pass and greedily
        // claimed width; a ratio-based overlay measures nothing.
        Capsule()
            .fill(Color.secondary.opacity(0.15))
            .frame(height: 6)
            .overlay(alignment: .leading) {
                GeometryReader { geo in
                    Capsule()
                        .fill(Color.accentColor)
                        .frame(width: geo.size.width * clamped)
                }
            }
            .accessibilityElement()
            .accessibilityLabel("完成进度")
            .accessibilityValue("\(Int((clamped * 100).rounded()))%")
    }
}

struct EmptyStateCard: View {
    let icon: String
    let title: String
    let message: String
    var actionTitle: String?
    var action: (() -> Void)?
    var secondaryActionTitle: String?
    var secondaryAction: (() -> Void)?

    var body: some View {
        VStack(spacing: 12) {
            Text(icon).font(.largeTitle)
            Text(title).font(.headline)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            HStack(spacing: 12) {
                if let secondaryActionTitle, let secondaryAction {
                    Button(secondaryActionTitle, action: secondaryAction)
                        .buttonStyle(.bordered)
                }
                if let actionTitle, let action {
                    Button(actionTitle, action: action)
                        .buttonStyle(.borderedProminent)
                }
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
    }
}
