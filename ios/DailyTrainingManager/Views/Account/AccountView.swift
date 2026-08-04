import SwiftData
import SwiftUI

struct AccountView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss

    @State private var user: CloudUserDTO?
    @State private var mode: AuthMode = .login
    @State private var username = ""
    @State private var password = ""
    @State private var confirmation = ""
    @State private var busy = false
    @State private var message: String?
    @State private var error: String?
    @State private var conflict = false

    var onDataChanged: (() -> Void)?

    enum AuthMode {
        case login, register
    }

    var body: some View {
        NavigationStack {
            Form {
                if let user {
                    Section("当前账号") {
                        Text(user.username)
                        Text("本地优先：离线可继续使用；同步按更新时间整库覆盖。")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                    Section {
                        if conflict {
                            Button("使用云端") { Task { await useCloud() } }
                                .disabled(busy)
                            Button("覆盖云端") { Task { await overwriteCloud() } }
                                .disabled(busy)
                        } else {
                            Button(busy ? "同步中…" : "立即同步") {
                                Task { await syncNow() }
                            }
                            .disabled(busy)
                            Button("退出登录", role: .destructive) {
                                AuthService.logout()
                                self.user = nil
                                message = "已退出登录（本地数据仍保留）"
                            }
                        }
                    }
                } else {
                    Section {
                        Picker("模式", selection: $mode) {
                            Text("登录").tag(AuthMode.login)
                            Text("注册").tag(AuthMode.register)
                        }
                        .pickerStyle(.segmented)
                        TextField("用户名", text: $username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        SecureField("密码", text: $password)
                        if mode == .register {
                            SecureField("确认密码", text: $confirmation)
                        }
                        Button(mode == .register ? "注册并同步" : "登录并同步") {
                            Task { await authenticate() }
                        }
                        .disabled(busy)
                    }
                }

                if let error {
                    Section {
                        Text(error).foregroundStyle(.red)
                    }
                }
                if let message {
                    Section {
                        Text(message).foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("账号与同步")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
            }
            .task { await refreshUser() }
        }
    }

    private func refreshUser() async {
        guard AuthService.isLoggedIn else {
            user = nil
            return
        }
        do {
            user = try await AuthService.me()
        } catch {
            AuthService.logout()
            user = nil
        }
    }

    private func authenticate() async {
        error = nil
        message = nil
        guard password.count >= 6 else {
            error = "密码至少需要 6 位"
            return
        }
        if mode == .register, password != confirmation {
            error = "两次输入的密码不一致"
            return
        }
        busy = true
        defer { busy = false }
        do {
            let loggedIn: CloudUserDTO
            if mode == .register {
                loggedIn = try await AuthService.register(username: username, password: password)
            } else {
                loggedIn = try await AuthService.login(username: username, password: password)
            }
            user = loggedIn
            password = ""
            confirmation = ""
            message = "登录成功，正在同步…"
            await syncNow()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func syncNow() async {
        busy = true
        defer { busy = false }
        error = nil
        conflict = false
        do {
            let result = try await SyncService.run(context: modelContext)
            switch result {
            case .idle:
                message = "已是最新"
            case .pushed:
                message = "已上传本地数据到云端"
                onDataChanged?()
            case .pulled:
                message = "已从云端拉取数据"
                onDataChanged?()
            case .conflict:
                conflict = true
                message = "云端数据较新，请选择保留哪一侧"
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func useCloud() async {
        busy = true
        defer { busy = false }
        do {
            try await SyncService.resolveUseCloud(context: modelContext)
            conflict = false
            message = "已使用云端数据"
            onDataChanged?()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func overwriteCloud() async {
        busy = true
        defer { busy = false }
        do {
            try await SyncService.resolveOverwriteCloud(context: modelContext)
            conflict = false
            message = "已用本地数据覆盖云端"
        } catch {
            self.error = error.localizedDescription
        }
    }
}
