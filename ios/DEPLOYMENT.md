# iOS 发布指南（TestFlight / App Store）

## 前提

- Apple Developer 账号
- 在 Xcode 中登录 Apple ID（Settings → Accounts）
- 真机或「Any iOS Device」用于 Archive

## 1. 配置签名

1. 打开 `ios/DailyTrainingManager.xcodeproj`
2. 选中 **DailyTrainingManager** target → **Signing & Capabilities**
3. 勾选 **Automatically manage signing**
4. 选择你的 **Team**
5. 如需修改 Bundle ID，在 `com.dailytraining.manager` 基础上改成唯一值

## 2. Archive

```bash
cd ios
xcodebuild \
  -project DailyTrainingManager.xcodeproj \
  -scheme DailyTrainingManager \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath build/DailyTrainingManager.xcarchive \
  archive
```

或在 Xcode：**Product → Archive**

## 3. 导出 / 上传 TestFlight

### Xcode Organizer（推荐）

Archive 完成后在 Organizer 中选择 **Distribute App** → **App Store Connect** → **Upload**

### 命令行

```bash
xcodebuild \
  -exportArchive \
  -archivePath build/DailyTrainingManager.xcarchive \
  -exportPath build/export \
  -exportOptionsPlist ExportOptions.plist
```

然后使用 **Transporter** 或 `xcrun altool` 上传 `build/export/DailyTrainingManager.ipa`。

## 4. TestFlight 测试

1. 登录 [App Store Connect](https://appstoreconnect.apple.com)
2. 创建 App（若尚未创建），Bundle ID 与工程一致
3. 在 **TestFlight** 标签页等待处理完成
4. 添加内部/外部测试员

## 版本号

- **Marketing Version**：`Info.plist` → `CFBundleShortVersionString`（用户可见，如 1.0.0）
- **Build Number**：`CFBundleVersion`（每次上传需递增）

## CI

推送至 `main` 或 `cursor/**` 且修改 `ios/` 时，GitHub Actions 会在 macOS 模拟器上执行 `build test`（见 `.github/workflows/ios.yml`）。

## 资源

- 重新生成图标：`python3 scripts/generate-ios-icons.py`（需 `pip install Pillow`）
- 重新生成工程：`python3 scripts/generate-xcodeproj.py`
