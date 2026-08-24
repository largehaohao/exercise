import SwiftData
import SwiftUI

struct AccountView: View {
    @Environment(\.modelContext) private var modelContext
    @Binding var isPresented: Bool

    @State private var user: CloudUserDTO?
    @State private var mode: AuthMode = .login
    @State private var username = ""
    @State private var password = ""
    @State private var confirmation = ""
    @State private var busy = false
    @State private var message: String?
    @State private var error: String?
    @State private var conflict = false
    @State private var pendingConflictAction: ConflictAction?
    @State private var workTask: Task<Void, Never>?

    var onDataChanged: (() -> Void)?
    var onStoreReload: (() -> Void)?

    enum AuthMode {
        case login, register
    }

    enum ConflictAction: Equatable {
        case useCloud, overwriteCloud
    }

    var body: some View {
        NavigationStack {
            Form {
                if busy {
                    Section {
                        Button("取消同步并关闭", role: .destructive) {
                            forceClose()
                        }
                    }
                }

                if let user {
                    Section("当前账号") {
                        Text(user.username)
                        Text("本地优先：离线可继续使用；同步按更新时间整库覆盖。")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                    Section {
                        if conflict {
                            Button("使用云端") {
                                pendingConflictAction = .useCloud
                            }
                            .disabled(busy)
                            Button("覆盖云端") {
                                pendingConflictAction = .overwriteCloud
                            }
                            .disabled(busy)
                        } else {
                            Button(busy ? "同步中…" : "立即同步") {
                                startWork { await syncNow() }
                            }
                            .disabled(busy)
                            Button("退出登录", role: .destructive) {
                                cancelWork()
                                AuthService.logout()
                                self.user = nil
                                busy = false
                                message = "已退出登录（本地数据仍保留）"
                                onStoreReload?()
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
                            startWork { await authenticate() }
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
            .tint(AppTheme.teal)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { forceClose() }
                }
            }
            .confirmationDialog(
                "同步冲突",
                isPresented: Binding(
                    get: { pendingConflictAction != nil },
                    set: { if !$0 { pendingConflictAction = nil } }
                ),
                titleVisibility: .visible
            ) {
                if pendingConflictAction == .useCloud {
                    Button("替换本机数据", role: .destructive) {
                        pendingConflictAction = nil
                        startWork { await useCloud() }
                    }
                }
                if pendingConflictAction == .overwriteCloud {
                    Button("覆盖云端数据", role: .destructive) {
                        pendingConflictAction = nil
                        startWork { await overwriteCloud() }
                    }
                }
                Button("取消", role: .cancel) { pendingConflictAction = nil }
            } message: {
                Text(
                    pendingConflictAction == .useCloud
                        ? "云端快照会替换本机的分类、动作、训练记录和模板。"
                        : "本机会覆盖云端，其他设备保存的训练记录会被替换。"
                )
            }
            .presentationDragIndicator(.visible)
            .task { await refreshUser() }
            .onDisappear { cancelWork() }
        }
    }

    private func forceClose() {
        cancelWork()
        isPresented = false
    }

    private func startWork(_ operation: @escaping @MainActor () async -> Void) {
        cancelWork()
        busy = true
        workTask = Task { @MainActor in
            await operation()
        }
    }

    private func cancelWork() {
        workTask?.cancel()
        workTask = nil
        busy = false
    }

    private func refreshUser() async {
        guard AuthService.isLoggedIn else {
            user = nil
            return
        }
        do {
            user = try await AuthService.me()
        } catch {
            if error is CancellationError { return }
            if (error as? APIError)?.isUnauthorized == true {
                AuthService.logout()
                user = nil
                onStoreReload?()
                return
            }
            self.error = error.localizedDescription
        }
    }

    private func authenticate() async {
        error = nil
        message = nil
        guard password.count >= 6 else {
            error = "密码至少需要 6 位"
            busy = false
            return
        }
        if mode == .register, password != confirmation {
            error = "两次输入的密码不一致"
            busy = false
            return
        }
        defer { if !Task.isCancelled { busy = false } }
        do {
            let loggedIn: CloudUserDTO
            if mode == .register {
                loggedIn = try await AuthService.register(username: username, password: password)
            } else {
                loggedIn = try await AuthService.login(username: username, password: password)
            }
            try Task.checkCancellation()
            user = loggedIn
            password = ""
            confirmation = ""
            isPresented = false
            onStoreReload?()
        } catch is CancellationError {
            message = "已取消"
        } catch {
            self.error = error.localizedDescription
            message = nil
        }
    }

    private func syncNow(managingBusy: Bool = true) async {
        if managingBusy {
            busy = true
        }
        defer { if managingBusy, !Task.isCancelled { busy = false } }
        error = nil
        conflict = false
        do {
            let result = try await SyncService.run(context: modelContext)
            try Task.checkCancellation()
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
        } catch is CancellationError {
            message = "同步已取消"
        } catch {
            self.error = error.localizedDescription
            message = nil
        }
    }

    private func useCloud() async {
        defer { if !Task.isCancelled { busy = false } }
        do {
            try await SyncService.resolveUseCloud(context: modelContext)
            try Task.checkCancellation()
            conflict = false
            message = "已使用云端数据"
            onDataChanged?()
        } catch is CancellationError {
            message = "已取消"
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func overwriteCloud() async {
        defer { if !Task.isCancelled { busy = false } }
        do {
            try await SyncService.resolveOverwriteCloud(context: modelContext)
            try Task.checkCancellation()
            conflict = false
            message = "已用本地数据覆盖云端"
            onDataChanged?()
        } catch is CancellationError {
            message = "已取消"
        } catch {
            self.error = error.localizedDescription
        }
    }
}
