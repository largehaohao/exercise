import SwiftUI

enum AppTheme {
    // Semantic roles mirror tokens.css. Keep the established API for consumers.
    static let background = Color(red: 16/255, green: 19/255, blue: 18/255)
    static let surface = Color(red: 25/255, green: 30/255, blue: 27/255)
    static let raised = Color(red: 35/255, green: 42/255, blue: 37/255)
    static let border = Color(red: 50/255, green: 60/255, blue: 52/255)
    static let ink = Color(red: 242/255, green: 245/255, blue: 239/255)
    static let muted = Color(red: 168/255, green: 179/255, blue: 169/255)
    static let teal = Color(red: 194/255, green: 242/255, blue: 121/255)
    static let tealSoft = Color(red: 41/255, green: 56/255, blue: 32/255)
    static let onAccent = Color(red: 24/255, green: 34/255, blue: 14/255)
    static let warm = Color(red: 237/255, green: 193/255, blue: 126/255)
    static let warmSoft = Color(red: 51/255, green: 45/255, blue: 34/255)
}

struct SurfaceCardModifier: ViewModifier {
    var tint: Color = .clear

    func body(content: Content) -> some View {
        content
            .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(tint == .clear ? AppTheme.border : tint.opacity(0.26), lineWidth: 1)
            }
            .overlay(alignment: .top) {
                // One-pixel top highlight, matching the web cards. No drop shadow.
                UnevenRoundedRectangle(
                    cornerRadii: .init(topLeading: 18, bottomLeading: 0, bottomTrailing: 0, topTrailing: 18),
                    style: .continuous
                )
                .stroke(AppTheme.ink.opacity(0.06), lineWidth: 1)
                .frame(height: 18)
            }
    }
}

extension View {
    /// Dark canvas plus one restrained accent wash. Child lists should hide
    /// their own scroll background so this shows through.
    func sportCanvas() -> some View {
        background {
            ZStack {
                AppTheme.background
                RadialGradient(
                    colors: [AppTheme.teal.opacity(0.16), .clear],
                    center: .topTrailing,
                    startRadius: 0,
                    endRadius: 460
                )
            }
            .ignoresSafeArea()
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
            Image(systemName: icon).font(.system(size: 28, weight: .medium))
                .foregroundStyle(AppTheme.teal)
                .frame(width: 64, height: 64)
                .background(AppTheme.tealSoft, in: RoundedRectangle(cornerRadius: 18))
                .accessibilityHidden(true)
            Text(title).font(.title3.weight(.semibold))
                .foregroundStyle(AppTheme.ink)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { actions }
                VStack(spacing: 12) { actions }
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .surfaceCard()
    }

    @ViewBuilder private var actions: some View {
                if let secondaryActionTitle, let secondaryAction {
                    Button(secondaryActionTitle, action: secondaryAction)
                        .buttonStyle(.bordered)
                        .tint(AppTheme.teal)
                        .controlSize(.large)
                }
                if let actionTitle, let action {
                    Button(actionTitle, action: action)
                        .buttonStyle(.borderedProminent)
                        .tint(AppTheme.teal)
                        .foregroundStyle(AppTheme.onAccent)
                        .controlSize(.large)
                }
    }
}

/// One category's slice of a session, used to draw progress per group
/// instead of as one number a 12-item leg can hide.
struct GroupProgress: Identifiable, Equatable {
    var id: String { name }
    let name: String
    let completed: Int
    let total: Int
}

struct SessionSlice: Equatable {
    var categoryName: String
    var groupLabel: String
    var completed: Bool
}

enum SessionProgressGroups {
    /// One segment per category, sized by item count. A single-category day
    /// breaks down by training group so the bar cannot collapse into one track.
    static func make(_ items: [SessionSlice]) -> [GroupProgress] {
        let categories = Set(items.map { $0.categoryName.isEmpty ? "未分组" : $0.categoryName })
        func key(_ item: SessionSlice) -> String {
            if categories.count > 1 {
                return item.categoryName.isEmpty ? "未分组" : item.categoryName
            }
            if !item.groupLabel.isEmpty { return item.groupLabel }
            return item.categoryName.isEmpty ? "未分组" : item.categoryName
        }
        var order: [String] = []
        var buckets: [String: (completed: Int, total: Int)] = [:]
        for item in items {
            let name = key(item)
            if buckets[name] == nil { order.append(name) }
            var entry = buckets[name] ?? (completed: 0, total: 0)
            entry.total += 1
            if item.completed { entry.completed += 1 }
            buckets[name] = entry
        }
        return order.map { name in
            let entry = buckets[name] ?? (completed: 0, total: 0)
            return GroupProgress(name: name, completed: entry.completed, total: entry.total)
        }
    }
}

/// Segments sized by each group's item count and filled by its completion,
/// so a 12-item leg and a 2-item leg are not drawn the same length.
struct ProgressSegments: View {
    let groups: [GroupProgress]
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let items = max(groups.reduce(0) { $0 + $1.total }, 1)
        GeometryReader { geo in
            HStack(spacing: 3) {
                ForEach(groups) { group in
                    let share = geo.size.width * CGFloat(group.total) / CGFloat(items)
                    let rate = group.total > 0 ? CGFloat(group.completed) / CGFloat(group.total) : 0
                    ZStack(alignment: .leading) {
                        Capsule().fill(AppTheme.raised)
                        Capsule().fill(AppTheme.teal)
                            .frame(width: max(share * rate, rate > 0 ? 4 : 0))
                    }
                    .frame(width: share)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.42), value: group.completed)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(group.name) 完成进度")
                    .accessibilityValue("\(group.completed) / \(group.total)")
                }
            }
        }
        .frame(height: 8)
        .accessibilityElement(children: .contain)
    }
}

struct TrainingProgressCard: View {
    let completed: Int
    let total: Int
    let hint: String
    var groups: [GroupProgress] = []
    @ScaledMetric(relativeTo: .title) private var ringSize = 80.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var rate: Double { total > 0 ? Double(completed) / Double(total) : 0 }

    var body: some View {
        HStack(spacing: 20) {
            ZStack {
                Circle().stroke(AppTheme.border, lineWidth: 6)
                Circle().trim(from: 0, to: min(max(rate, 0), 1))
                    .stroke(AppTheme.teal, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.42), value: rate)
                Text("\(Int((rate * 100).rounded()))%")
                    .font(.title3.bold()).monospacedDigit()
                    .foregroundStyle(AppTheme.ink)
            }
            .frame(width: ringSize, height: ringSize)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 8) {
                Text("完成进度")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.muted)
                Text("已完成 \(completed) / \(total)")
                    .font(.headline).monospacedDigit()
                    .foregroundStyle(AppTheme.ink)
                if !groups.isEmpty {
                    ProgressSegments(groups: groups)
                    ProgressLegend(groups: groups)
                }
                Text(hint).font(.caption).foregroundStyle(AppTheme.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(20)
        .surfaceCard()
        .accessibilityElement(children: .combine)
    }
}

/// Names every segment with the same completed/total pair the bar draws.
struct ProgressLegend: View {
    let groups: [GroupProgress]

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 108), alignment: .leading)], spacing: 4) {
            ForEach(groups) { group in
                HStack(spacing: 5) {
                    Circle()
                        .fill(group.completed == group.total && group.total > 0 ? AppTheme.teal : AppTheme.raised)
                        .overlay(Circle().stroke(AppTheme.border, lineWidth: 1))
                        .frame(width: 6, height: 6)
                    Text(group.name)
                        .lineLimit(1)
                    Text("\(group.completed)/\(group.total)")
                        .monospacedDigit()
                        .foregroundStyle(AppTheme.ink)
                }
                .font(.caption2)
                .foregroundStyle(AppTheme.muted)
            }
        }
        .accessibilityHidden(true)
    }
}
