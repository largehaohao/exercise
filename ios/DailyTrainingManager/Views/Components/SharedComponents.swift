import SwiftUI

enum AppTheme {
    static let ink = Color(red: 0.09, green: 0.13, blue: 0.12)
    static let muted = Color(red: 0.39, green: 0.44, blue: 0.42)
    static let teal = Color(red: 0.05, green: 0.42, blue: 0.39)
    static let tealSoft = Color(red: 0.84, green: 0.95, blue: 0.91)
    static let warm = Color(red: 0.78, green: 0.49, blue: 0.31)
    static let warmSoft = Color(red: 0.97, green: 0.90, blue: 0.84)
}

struct SurfaceCardModifier: ViewModifier {
    var tint: Color = .clear

    func body(content: Content) -> some View {
        content
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(tint == .clear ? Color.primary.opacity(0.08) : tint.opacity(0.26), lineWidth: 1)
            }
    }
}

extension View {
    func surfaceCard(tint: Color = .clear) -> some View {
        modifier(SurfaceCardModifier(tint: tint))
    }
}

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
            .fill(AppTheme.teal.opacity(0.12))
            .frame(height: 6)
            .overlay(alignment: .leading) {
                GeometryReader { geo in
                    Capsule()
                        .fill(AppTheme.teal)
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
            Text(icon).font(.system(size: 30))
                .foregroundStyle(AppTheme.teal)
            Text(title).font(.title3.weight(.semibold))
                .foregroundStyle(AppTheme.ink)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            HStack(spacing: 12) {
                if let secondaryActionTitle, let secondaryAction {
                    Button(secondaryActionTitle, action: secondaryAction)
                        .buttonStyle(.bordered)
                        .tint(AppTheme.teal)
                }
                if let actionTitle, let action {
                    Button(actionTitle, action: action)
                        .buttonStyle(.borderedProminent)
                        .tint(AppTheme.teal)
                }
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .surfaceCard(tint: AppTheme.teal)
    }
}
