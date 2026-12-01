import SwiftUI
import UIKit

enum AppTheme {
    /// Dynamic dual-theme editorial athletic palette mirroring web tokens.css & sport.css:
    /// - Dark Luxury: #0A0A0A obsidian + #121212 surface + #262624 hairline + #D4FF00 electric volt + #FF4D1A signal
    /// - Light Editorial: #F5F4F0 chalk + #FFFFFF surface + #DFDDD5 hairline + #111110 carbon + #E8431B vermilion
    private static func adaptive(dark: UIColor, light: UIColor) -> Color {
        Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .light ? light : dark
        })
    }

    private static func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> UIColor {
        UIColor(red: r / 255, green: g / 255, blue: b / 255, alpha: 1)
    }

    static let background = adaptive(dark: rgb(10, 10, 10), light: rgb(245, 244, 240))
    static let surface = adaptive(dark: rgb(18, 18, 18), light: rgb(255, 255, 255))
    static let raised = adaptive(dark: rgb(26, 26, 24), light: rgb(236, 234, 227))
    static let border = adaptive(dark: rgb(38, 38, 36), light: rgb(223, 221, 213))
    static let borderStrong = adaptive(dark: rgb(245, 245, 243), light: rgb(17, 17, 16))
    static let ink = adaptive(dark: rgb(245, 245, 243), light: rgb(17, 17, 16))
    static let muted = adaptive(dark: rgb(142, 142, 138), light: rgb(92, 91, 86))
    static let teal = adaptive(dark: rgb(212, 255, 0), light: rgb(232, 67, 27))
    static let tealSoft = adaptive(dark: rgb(28, 32, 13), light: rgb(253, 236, 231))
    static let onAccent = adaptive(dark: rgb(10, 10, 10), light: rgb(255, 255, 255))
    static let signal = adaptive(dark: rgb(255, 77, 26), light: rgb(255, 84, 40))
    static let warm = adaptive(dark: rgb(255, 176, 32), light: rgb(184, 107, 0))
    static let warmSoft = adaptive(dark: rgb(36, 29, 14), light: rgb(254, 245, 231))

    /// Always-dark matte carbon scoreboard surface (matches web hero card & highlight stat card).
    static let heroSurface = adaptive(dark: rgb(18, 18, 18), light: rgb(17, 17, 16))
    static let heroInk = Color(uiColor: rgb(245, 245, 243))
    static let heroMuted = adaptive(dark: rgb(142, 142, 138), light: rgb(158, 157, 150))
    static let heroTrack = adaptive(dark: rgb(38, 38, 36), light: rgb(42, 42, 40))
    static let heroAccent = adaptive(dark: rgb(212, 255, 0), light: rgb(255, 84, 40))

    /// Stable high-contrast pair for selected chips and weekday tiles.
    /// Does not follow the system trait, so `preferredColorScheme` cannot
    /// leave a dark surface paired with a light selected fill.
    static let selectedFill = Color(uiColor: rgb(212, 255, 0))
    static let selectedInk = Color(uiColor: rgb(10, 10, 10))

    static let cardRadius: CGFloat = 6
    static let inputRadius: CGFloat = 4
}

struct SurfaceCardModifier: ViewModifier {
    var tint: Color = .clear
    var topRule: Color? = nil

    func body(content: Content) -> some View {
        content
            .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: AppTheme.cardRadius, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: AppTheme.cardRadius, style: .continuous)
                    .stroke(tint == .clear ? AppTheme.border : tint.opacity(0.45), lineWidth: 1)
            }
            .overlay(alignment: .top) {
                if let topRule {
                    Rectangle()
                        .fill(topRule)
                        .frame(height: 2)
                        .clipShape(UnevenRoundedRectangle(
                            cornerRadii: .init(topLeading: AppTheme.cardRadius, bottomLeading: 0, bottomTrailing: 0, topTrailing: AppTheme.cardRadius),
                            style: .continuous
                        ))
                }
            }
    }
}

extension View {
    /// Flat architectural editorial canvas — zero ambient AI corner glows.
    func sportCanvas() -> some View {
        background(AppTheme.background.ignoresSafeArea())
    }
}

extension View {
    func surfaceCard(tint: Color = .clear, topRule: Color? = nil) -> some View {
        modifier(SurfaceCardModifier(tint: tint, topRule: topRule))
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
            Image(systemName: icon).font(.system(size: 26, weight: .medium))
                .foregroundStyle(AppTheme.teal)
                .frame(width: 56, height: 56)
                .background(AppTheme.tealSoft, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                .accessibilityHidden(true)
            Text(title).font(.title3.weight(.bold))
                .foregroundStyle(AppTheme.ink)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(AppTheme.muted)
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
    var onHero: Bool = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let items = max(groups.reduce(0) { $0 + $1.total }, 1)
        let trackColor = onHero ? AppTheme.heroTrack : AppTheme.raised
        let fillColor = onHero ? AppTheme.heroAccent : AppTheme.teal
        GeometryReader { geo in
            HStack(spacing: 3) {
                ForEach(groups) { group in
                    let share = geo.size.width * CGFloat(group.total) / CGFloat(items)
                    let rate = group.total > 0 ? CGFloat(group.completed) / CGFloat(group.total) : 0
                    ZStack(alignment: .leading) {
                        RoundedRectangle(cornerRadius: 1).fill(trackColor)
                        RoundedRectangle(cornerRadius: 1).fill(fillColor)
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
        .frame(height: 6)
        .accessibilityElement(children: .contain)
    }
}

struct TrainingProgressCard: View {
    let completed: Int
    let total: Int
    let hint: String
    var groups: [GroupProgress] = []
    @ScaledMetric(relativeTo: .title) private var ringSize = 84.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var rate: Double { total > 0 ? Double(completed) / Double(total) : 0 }
    private var isComplete: Bool { total > 0 && completed >= total }

    var body: some View {
        HStack(spacing: 20) {
            ZStack {
                Circle().stroke(AppTheme.heroTrack, lineWidth: 6)
                Circle().trim(from: 0, to: min(max(rate, 0), 1))
                    .stroke(AppTheme.heroAccent, style: StrokeStyle(lineWidth: 6, lineCap: .butt))
                    .rotationEffect(.degrees(-90))
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.42), value: rate)
                Text("\(Int((rate * 100).rounded()))%")
                    .font(.system(.title2, design: .default, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(AppTheme.heroInk)
            }
            .frame(width: ringSize, height: ringSize)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 8) {
                Text("完成进度")
                    .font(.caption2.weight(.bold))
                    .tracking(1.2)
                    .foregroundStyle(AppTheme.heroMuted)
                Text("已完成 \(completed) / \(total)")
                    .font(.headline.weight(.bold)).monospacedDigit()
                    .foregroundStyle(AppTheme.heroInk)
                if !groups.isEmpty {
                    ProgressSegments(groups: groups, onHero: true)
                    ProgressLegend(groups: groups, onHero: true)
                }
                Text(hint).font(.caption).foregroundStyle(AppTheme.heroMuted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(20)
        .background(AppTheme.heroSurface, in: RoundedRectangle(cornerRadius: AppTheme.cardRadius, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: AppTheme.cardRadius, style: .continuous)
                .stroke(isComplete ? AppTheme.heroAccent : AppTheme.border, lineWidth: 1)
        }
        .overlay(alignment: .top) {
            Rectangle()
                .fill(isComplete ? AppTheme.heroAccent : AppTheme.heroInk)
                .frame(height: 2)
                .clipShape(UnevenRoundedRectangle(
                    cornerRadii: .init(topLeading: AppTheme.cardRadius, bottomLeading: 0, bottomTrailing: 0, topTrailing: AppTheme.cardRadius),
                    style: .continuous
                ))
        }
        .accessibilityElement(children: .combine)
    }
}

/// Names every segment with the same completed/total pair the bar draws.
struct ProgressLegend: View {
    let groups: [GroupProgress]
    var onHero: Bool = false

    var body: some View {
        let doneColor = onHero ? AppTheme.heroAccent : AppTheme.teal
        let trackColor = onHero ? AppTheme.heroTrack : AppTheme.raised
        let textColor = onHero ? AppTheme.heroInk : AppTheme.ink
        let mutedColor = onHero ? AppTheme.heroMuted : AppTheme.muted
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 108), alignment: .leading)], spacing: 4) {
            ForEach(groups) { group in
                HStack(spacing: 5) {
                    Circle()
                        .fill(group.completed == group.total && group.total > 0 ? doneColor : trackColor)
                        .overlay(Circle().stroke(onHero ? AppTheme.heroMuted.opacity(0.4) : AppTheme.border, lineWidth: 1))
                        .frame(width: 6, height: 6)
                    Text(group.name)
                        .lineLimit(1)
                    Text("\(group.completed)/\(group.total)")
                        .monospacedDigit()
                        .foregroundStyle(textColor)
                }
                .font(.caption2)
                .foregroundStyle(mutedColor)
            }
        }
        .accessibilityHidden(true)
    }
}

/// Editorial athletic rest stopwatch bar embedded above TodayView's action bar.
struct RestTimerBarView: View {
    let trigger: Int
    let onClose: () -> Void

    @State private var duration: Int = 90
    @State private var remaining: Int = 90
    @State private var running: Bool = true
    @State private var finishTick: Int = 0

    private let presets = [30, 60, 90, 120]

    private var clockText: String {
        let s = max(0, remaining)
        return String(format: "%02d:%02d", s / 60, s % 60)
    }

    private var progressRatio: CGFloat {
        guard duration > 0 else { return 1 }
        return CGFloat(duration - remaining) / CGFloat(duration)
    }

    var body: some View {
        VStack(spacing: 0) {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Rectangle().fill(AppTheme.border)
                    Rectangle()
                        .fill(AppTheme.teal)
                        .frame(width: geo.size.width * min(max(progressRatio, 0), 1))
                }
            }
            .frame(height: 3)

            HStack(spacing: 10) {
                HStack(spacing: 6) {
                    Image(systemName: "timer")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(AppTheme.teal)
                    Text(clockText)
                        .font(.headline.monospacedDigit().weight(.bold))
                        .foregroundStyle(AppTheme.ink)
                }

                HStack(spacing: 4) {
                    ForEach(presets, id: \.self) { sec in
                        Button("\(sec)s") {
                            duration = sec
                            remaining = sec
                            running = true
                        }
                        .font(.caption2.monospaced().weight(.semibold))
                        .padding(.horizontal, 6)
                        .padding(.vertical, 4)
                        .foregroundStyle(duration == sec ? AppTheme.background : AppTheme.ink)
                        .background(
                            duration == sec ? AppTheme.ink : AppTheme.raised,
                            in: RoundedRectangle(cornerRadius: AppTheme.inputRadius)
                        )
                        .buttonStyle(.plain)
                    }
                }

                Spacer(minLength: 0)

                HStack(spacing: 4) {
                    Button("+15s") {
                        remaining += 15
                        duration = max(duration, remaining)
                        running = true
                    }
                    .font(.caption2.monospaced().weight(.semibold))
                    .padding(.horizontal, 6)
                    .padding(.vertical, 4)
                    .foregroundStyle(AppTheme.ink)
                    .background(AppTheme.raised, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                    .buttonStyle(.plain)

                    Button(remaining == 0 ? "重计" : (running ? "暂停" : "继续")) {
                        if remaining == 0 {
                            remaining = duration
                            running = true
                        } else {
                            running.toggle()
                        }
                    }
                    .font(.caption2.monospaced().weight(.bold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .foregroundStyle(AppTheme.background)
                    .background(AppTheme.ink, in: RoundedRectangle(cornerRadius: AppTheme.inputRadius))
                    .buttonStyle(.plain)

                    Button(action: onClose) {
                        Image(systemName: "xmark")
                            .font(.caption2.weight(.bold))
                            .frame(width: 24, height: 24)
                            .foregroundStyle(AppTheme.muted)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("关闭休息计时器")
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
        }
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: AppTheme.cardRadius))
        .overlay {
            RoundedRectangle(cornerRadius: AppTheme.cardRadius)
                .stroke(remaining == 0 ? AppTheme.teal : AppTheme.borderStrong, lineWidth: 1)
        }
        .clipShape(RoundedRectangle(cornerRadius: AppTheme.cardRadius))
        .sensoryFeedback(.success, trigger: finishTick)
        .onChange(of: trigger) { _, _ in
            remaining = duration
            running = true
        }
        .task(id: running) {
            guard running else { return }
            while !Task.isCancelled && running {
                try? await Task.sleep(for: .seconds(1))
                guard !Task.isCancelled, running else { break }
                if remaining <= 1 {
                    remaining = 0
                    running = false
                    finishTick += 1
                } else {
                    remaining -= 1
                }
            }
        }
    }
}
