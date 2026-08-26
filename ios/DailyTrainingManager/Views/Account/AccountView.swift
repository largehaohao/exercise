import PhotosUI
import SwiftData
import SwiftUI

enum AccountIdentityPresentation {
    static func accessibilityLabel(for user: CloudUserDTO) -> String {
        "账号，\(user.displayName)"
    }
}

enum AccountLoginPresentation {
    static let title = "欢迎回来"
    static let subtitle = "登录后同步你的训练进度"
    static let localDataNote = "本地数据仍会保留"

    static func primaryActionTitle(
        for mode: AccountView.AuthMode,
        method: AccountView.LoginMethod = .password
    ) -> String {
        guard method == .password else { return "登录并同步" }
        return mode == .register ? "注册并同步" : "登录并同步"
    }

    static func modePrompt(for mode: AccountView.AuthMode) -> String {
        mode == .login ? "还没有账号？" : "已有账号？"
    }

    static func modeToggleTitle(for mode: AccountView.AuthMode) -> String {
        mode == .login ? "注册" : "登录"
    }
}

enum AccountSessionState: Equatable {
    case loading
    case loggedOut
    case loggedIn
    case unavailable
}

enum AccountSessionPresentation {
    static func initialState(isLoggedIn: Bool) -> AccountSessionState {
        isLoggedIn ? .loading : .loggedOut
    }
}

struct AccountView: View {
    @Environment(\.modelContext) private var modelContext
    @Binding var isPresented: Bool

    @State private var user: CloudUserDTO?
    @State private var sessionState = AccountSessionPresentation.initialState(isLoggedIn: AuthService.isLoggedIn)
    @State private var loginMethod: LoginMethod = .password
    @State private var mode: AuthMode = .login
    @State private var username = ""
    @State private var password = ""
    @State private var confirmation = ""
    @State private var phone = ""
    @State private var smsCode = ""
    @State private var smsCooldown = 0
    @State private var profileNickname = ""
    @State private var profileEditing = false
    @State private var avatarPickerItem: PhotosPickerItem?
    @State private var avatarVersion = 0
    @State private var showingDisplayName = false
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

    enum LoginMethod: String, CaseIterable, Identifiable {
        case password = "密码登录"
        case sms = "短信登录"

        var id: String { rawValue }
    }

    enum ConflictAction: Equatable {
        case useCloud, overwriteCloud
    }

    var body: some View {
        NavigationStack {
            switch sessionState {
            case .loading:
                accountLoadingContent
            case .loggedIn:
                if let user {
                    accountContent(for: user)
                } else {
                    accountLoadingContent
                }
            case .loggedOut:
                loginContent
            case .unavailable:
                accountUnavailableContent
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
        .task(id: smsCooldown) {
            guard smsCooldown > 0 else { return }
            try? await Task.sleep(for: .seconds(1))
            if !Task.isCancelled {
                smsCooldown = max(0, smsCooldown - 1)
            }
        }
        .onChange(of: avatarPickerItem) { _, item in
            guard let item else { return }
            startWork { await uploadPickedAvatar(item) }
        }
        .onDisappear { cancelWork() }
    }

    @ViewBuilder
    private func accountContent(for user: CloudUserDTO) -> some View {
        Form {
            if busy {
                Section {
                    Button("取消同步并关闭", role: .destructive) {
                        forceClose()
                    }
                }
            }

            Section {
                HStack(spacing: 12) {
                    identityAvatarView(for: user)
                    Spacer(minLength: 8)
                    Button {
                        profileEditing.toggle()
                        if !profileEditing {
                            profileNickname = user.nickname ?? ""
                        }
                    } label: {
                        Image(systemName: "gearshape")
                            .font(.title3)
                            .foregroundStyle(.secondary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(profileEditing ? "取消编辑" : "编辑资料")
                }
                if profileEditing {
                    TextField("昵称", text: $profileNickname)
                    PhotosPicker(selection: $avatarPickerItem, matching: .images) {
                        Label("从相册选择头像", systemImage: "photo")
                    }
                    .disabled(busy)
                    Button("保存资料") {
                        startWork { await saveProfile() }
                    }
                    .disabled(busy)
                } else {
                    Text("本地优先：离线可继续使用；同步按更新时间整库覆盖。")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            MembershipStatusView(userID: user.id)
                .id(user.id)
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
                        sessionState = .loggedOut
                        showingDisplayName = false
                        busy = false
                        message = "已退出登录（本地数据仍保留）"
                        onStoreReload?()
                    }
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
    }

    private var loginContent: some View {
        ScrollView {
            VStack(spacing: 24) {
                loginHeader

                if busy {
                    Button("取消同步并关闭", role: .destructive) {
                        forceClose()
                    }
                    .font(.subheadline.weight(.medium))
                }

                VStack(spacing: 18) {
                    loginMethodControl
                    if loginMethod == .sms {
                        smsLoginFields
                    } else {
                        passwordLoginFields
                    }
                    primaryLoginButton
                }
                .padding(20)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                .overlay {
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .stroke(AppTheme.teal.opacity(0.18), lineWidth: 1)
                }
                .shadow(color: .black.opacity(0.06), radius: 18, y: 8)

                HStack(spacing: 8) {
                    Image(systemName: "lock.shield")
                    Text(AccountLoginPresentation.localDataNote)
                }
                .font(.footnote.weight(.medium))
                .foregroundStyle(.secondary)

                loginFeedback
            }
            .padding(.horizontal, 20)
            .padding(.top, 24)
            .padding(.bottom, 32)
            .frame(maxWidth: 560)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Color(uiColor: .systemGroupedBackground).ignoresSafeArea())
    }

    private var accountLoadingContent: some View {
        VStack(spacing: 14) {
            ProgressView()
                .controlSize(.large)
            Text("正在加载账号信息…")
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(uiColor: .systemGroupedBackground).ignoresSafeArea())
    }

    private var accountUnavailableContent: some View {
        VStack(spacing: 14) {
            Image(systemName: "wifi.exclamationmark")
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(AppTheme.warm)
            Text("暂时无法加载账号信息")
                .font(.headline)
                .foregroundStyle(AppTheme.ink)
            if let error {
                Text(error)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
            Button("重试") {
                Task { await refreshUser() }
            }
            .buttonStyle(.borderedProminent)
            .tint(AppTheme.teal)
        }
        .padding(24)
        .frame(maxWidth: 440)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(uiColor: .systemGroupedBackground).ignoresSafeArea())
    }

    private var loginHeader: some View {
        VStack(spacing: 12) {
            ZStack {
                Circle()
                    .fill(AppTheme.tealSoft)
                Image(systemName: "arrow.triangle.2.circlepath")
                    .font(.system(size: 28, weight: .semibold))
                    .foregroundStyle(AppTheme.teal)
            }
            .frame(width: 68, height: 68)

            Text(AccountLoginPresentation.title)
                .font(.system(.largeTitle, design: .rounded).weight(.bold))
                .foregroundStyle(AppTheme.ink)
            Text(AccountLoginPresentation.subtitle)
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private var loginMethodControl: some View {
        HStack(spacing: 4) {
            ForEach(LoginMethod.allCases) { method in
                Button {
                    withAnimation(.easeInOut(duration: 0.2)) {
                        loginMethod = method
                    }
                } label: {
                    Text(method.rawValue)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(loginMethod == method ? Color.white : AppTheme.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 11)
                        .background(
                            loginMethod == method ? AppTheme.teal : Color.clear,
                            in: Capsule()
                        )
                }
                .buttonStyle(.plain)
                .accessibilityLabel(method.rawValue)
                .accessibilityValue(loginMethod == method ? "已选择" : "未选择")
            }
        }
        .padding(4)
        .background(AppTheme.teal.opacity(0.08), in: Capsule())
    }

    private var passwordLoginFields: some View {
        VStack(spacing: 12) {
            authModeToggle
            inputCard(icon: "person", title: "用户名") {
                TextField("请输入用户名", text: $username)
                    .textFieldStyle(.plain)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            inputCard(icon: "lock", title: "密码") {
                SecureField("请输入密码", text: $password)
                    .textFieldStyle(.plain)
            }
            if mode == .register {
                inputCard(icon: "lock.rotation", title: "确认密码") {
                    SecureField("再次输入密码", text: $confirmation)
                        .textFieldStyle(.plain)
                }
            }
        }
    }

    private var smsLoginFields: some View {
        VStack(spacing: 12) {
            inputCard(icon: "phone", title: "手机号") {
                TextField("请输入手机号", text: $phone)
                    .textFieldStyle(.plain)
                    .keyboardType(.phonePad)
                    .textContentType(.telephoneNumber)
            }
            inputCard(icon: "number.circle", title: "验证码") {
                HStack(spacing: 8) {
                    TextField("6 位验证码", text: $smsCode)
                        .textFieldStyle(.plain)
                        .keyboardType(.numberPad)
                        .textContentType(.oneTimeCode)
                    Button(smsCooldown > 0 ? "\(smsCooldown)s" : "获取验证码") {
                        startWork { await sendSmsCode() }
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.teal)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(AppTheme.tealSoft, in: Capsule())
                    .disabled(busy || smsCooldown > 0)
                    .opacity(busy || smsCooldown > 0 ? 0.55 : 1)
                }
            }
        }
    }

    private var authModeToggle: some View {
        HStack(spacing: 5) {
            Text(AccountLoginPresentation.modePrompt(for: mode))
                .foregroundStyle(.secondary)
            Button(AccountLoginPresentation.modeToggleTitle(for: mode)) {
                withAnimation(.easeInOut(duration: 0.2)) {
                    mode = mode == .login ? .register : .login
                }
            }
            .fontWeight(.semibold)
            .foregroundStyle(AppTheme.teal)
        }
        .font(.subheadline)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var primaryLoginButton: some View {
        Button {
            if loginMethod == .sms {
                startWork { await authenticateWithSms() }
            } else {
                startWork { await authenticate() }
            }
        } label: {
            HStack(spacing: 8) {
                if busy {
                    ProgressView()
                        .tint(.white)
                }
                Text(AccountLoginPresentation.primaryActionTitle(for: mode, method: loginMethod))
                    .font(.headline.weight(.semibold))
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity)
            .frame(height: 52)
            .background(
                AppTheme.teal.opacity(busy ? 0.55 : 1),
                in: RoundedRectangle(cornerRadius: 16, style: .continuous)
            )
        }
        .buttonStyle(.plain)
        .disabled(busy)
        .accessibilityHint("登录后同步训练数据")
    }

    @ViewBuilder
    private var loginFeedback: some View {
        if let error {
            feedbackCard(text: error, icon: "exclamationmark.triangle", tint: .red)
        }
        if let message {
            feedbackCard(text: message, icon: "checkmark.circle", tint: AppTheme.teal)
        }
    }

    private func feedbackCard(text: String, icon: String, tint: Color) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: icon)
                .font(.subheadline.weight(.semibold))
            Text(text)
                .font(.footnote)
                .multilineTextAlignment(.leading)
        }
        .foregroundStyle(tint)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(tint.opacity(0.1), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    @ViewBuilder
    private func inputCard<Content: View>(
        icon: String,
        title: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.body.weight(.semibold))
                .foregroundStyle(AppTheme.teal)
                .frame(width: 22)
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                content()
                    .font(.body)
                    .foregroundStyle(AppTheme.ink)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(minHeight: 60)
        .background(Color(uiColor: .systemBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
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
            sessionState = .loggedOut
            return
        }
        sessionState = .loading
        do {
            let loadedUser = try await AuthService.me()
            try Task.checkCancellation()
            user = loadedUser
            profileNickname = loadedUser.nickname ?? ""
            profileEditing = false
            avatarVersion += 1
            error = nil
            sessionState = .loggedIn
        } catch {
            if error is CancellationError { return }
            if (error as? APIError)?.isUnauthorized == true {
                AuthService.logout()
                user = nil
                sessionState = .loggedOut
                onStoreReload?()
                return
            }
            self.error = error.localizedDescription
            sessionState = .unavailable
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
            sessionState = .loggedIn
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

    private func sendSmsCode() async {
        error = nil
        message = nil
        let trimmed = PhoneFormatting.normalize(phone) ?? ""
        guard !trimmed.isEmpty else {
            error = "请输入有效的手机号"
            busy = false
            return
        }
        defer { if !Task.isCancelled { busy = false } }
        do {
            smsCooldown = try await AuthService.sendSmsCode(phone: trimmed)
            message = "验证码已发送"
        } catch is CancellationError {
            message = "已取消"
        } catch {
            self.error = error.localizedDescription
            message = nil
        }
    }

    private func authenticateWithSms() async {
        error = nil
        message = nil
        let trimmedPhone = PhoneFormatting.normalize(phone) ?? ""
        let trimmedCode = smsCode.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedPhone.isEmpty else {
            error = "请输入有效的手机号"
            busy = false
            return
        }
        guard trimmedCode.count == 6, trimmedCode.allSatisfy(\.isNumber) else {
            error = "请输入 6 位验证码"
            busy = false
            return
        }
        defer { if !Task.isCancelled { busy = false } }
        do {
            let loggedIn = try await AuthService.loginWithSms(phone: trimmedPhone, code: trimmedCode)
            try Task.checkCancellation()
            user = loggedIn
            sessionState = .loggedIn
            smsCode = ""
            isPresented = false
            onStoreReload?()
        } catch is CancellationError {
            message = "已取消"
        } catch {
            self.error = error.localizedDescription
            message = nil
        }
    }

    @ViewBuilder
    private func avatarView(for user: CloudUserDTO) -> some View {
        if let url = resolvedAvatarURL(for: user) {
            AsyncImage(url: url) { image in
                image.resizable().scaledToFill()
            } placeholder: {
                Circle().fill(Color.gray.opacity(0.2))
            }
            .frame(width: 44, height: 44)
            .clipShape(Circle())
        } else {
            Circle()
                .fill(AppTheme.teal.opacity(0.15))
                .frame(width: 44, height: 44)
                .overlay {
                    Text(String(user.displayName.prefix(1)))
                        .font(.headline)
                        .foregroundStyle(AppTheme.teal)
                }
        }
    }

    private func identityAvatarView(for user: CloudUserDTO) -> some View {
        avatarView(for: user)
            .contentShape(Circle())
            .overlay(alignment: .topLeading) {
                if showingDisplayName {
                    Text(user.displayName)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(AppTheme.ink)
                        .lineLimit(1)
                        .fixedSize(horizontal: true, vertical: false)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(.regularMaterial, in: Capsule())
                        .overlay {
                            Capsule()
                                .stroke(AppTheme.teal.opacity(0.18), lineWidth: 1)
                        }
                        .offset(x: 52)
                        .transition(.scale(scale: 0.92, anchor: .leading).combined(with: .opacity))
                        .zIndex(1)
                }
            }
            .onLongPressGesture(minimumDuration: 0.35, maximumDistance: 20) {
                withAnimation(.easeOut(duration: 0.15)) {
                    showingDisplayName = true
                }
            }
            .task(id: showingDisplayName) {
                guard showingDisplayName else { return }
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                guard !Task.isCancelled else { return }
                withAnimation(.easeIn(duration: 0.15)) {
                    showingDisplayName = false
                }
            }
            .help(user.displayName)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(AccountIdentityPresentation.accessibilityLabel(for: user))
            .accessibilityHint("长按查看用户名")
    }

    private func resolvedAvatarURL(for user: CloudUserDTO) -> URL? {
        guard var url = APIClient.resolveAssetURL(user.avatarUrl) else { return nil }
        if avatarVersion > 0 {
            var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
            var items = components?.queryItems ?? []
            items.append(URLQueryItem(name: "v", value: String(avatarVersion)))
            components?.queryItems = items
            if let busted = components?.url { url = busted }
        }
        return url
    }

    private func uploadPickedAvatar(_ item: PhotosPickerItem) async {
        error = nil
        message = nil
        defer {
            if !Task.isCancelled {
                busy = false
                avatarPickerItem = nil
            }
        }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                error = "无法读取所选图片"
                return
            }
            let mimeType: String
            if let contentType = item.supportedContentTypes.first?.preferredMIMEType,
               contentType.hasPrefix("image/") {
                mimeType = contentType
            } else {
                mimeType = "image/jpeg"
            }
            let updated = try await AuthService.uploadAvatar(imageData: data, mimeType: mimeType)
            try Task.checkCancellation()
            user = updated
            avatarVersion += 1
            message = "头像已更新"
        } catch is CancellationError {
            message = "已取消"
        } catch {
            self.error = error.localizedDescription
            message = nil
        }
    }

    private func saveProfile() async {
        error = nil
        message = nil
        defer { if !Task.isCancelled { busy = false } }
        do {
            let nickname = profileNickname.trimmingCharacters(in: .whitespacesAndNewlines)
            let updated = try await AuthService.updateProfile(
                nickname: nickname.isEmpty ? "" : nickname
            )
            try Task.checkCancellation()
            user = updated
            profileNickname = updated.nickname ?? ""
            profileEditing = false
            message = "资料已保存"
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
