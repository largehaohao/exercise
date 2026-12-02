import SwiftUI

struct MembershipStatusView: View {
    let userID: Int64
    @StateObject private var model = MembershipStatusModel()
    @State private var refreshVersion = 0

    var body: some View {
        Section("账号会员") {
            if let membership = model.membership {
                Label(MembershipPresentation.label(for: membership), systemImage: "person.crop.circle.badge.checkmark")
                if let expiresAt = membership.expiresAt {
                    Text("有效期至 \(Date(timeIntervalSince1970: Double(expiresAt) / 1000).formatted(date: .abbreviated, time: .shortened))")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if membership.isMock {
                    Text("开发模拟会员 · 非真实支付")
                        .font(.footnote)
                        .foregroundStyle(AppTheme.warm)
                }
            } else if let error = model.error {
                Text(error).foregroundStyle(AppTheme.muted)
            } else {
                ProgressView("正在读取会员状态…")
            }
            Text("在线私教、更多模板库暂未开放。现有训练功能继续免费使用。")
                .font(.footnote)
                .foregroundStyle(AppTheme.muted)
            Button("刷新会员状态") { refreshVersion += 1 }
        }
        .listRowBackground(AppTheme.surface)
        .task(id: "\(userID)-\(refreshVersion)") { await model.load(userID: userID) }
    }
}
