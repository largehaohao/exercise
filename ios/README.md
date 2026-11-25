# Daily Training Manager — iOS

原生 iOS 版（SwiftUI + SwiftData），移植自 Web 版全部功能。

## 要求

- Xcode 15+（推荐 Xcode 16）
- iOS 17.0+

## 快速开始

### 方式 A：直接打开（推荐）

仓库已包含预生成的 Xcode 工程：

```bash
open ios/DailyTrainingManager.xcodeproj
```

在 Xcode 中选择 **DailyTrainingManager** scheme，运行到模拟器或真机。单元测试：`Cmd + U`。

### 方式 B：XcodeGen 重新生成

```bash
cd ios
xcodegen generate
open DailyTrainingManager.xcodeproj
```

### 方式 C：脚本重新生成工程

```bash
python3 scripts/generate-xcodeproj.py
open ios/DailyTrainingManager.xcodeproj
```

## 功能对照

| Web 功能 | iOS 实现 |
|---------|---------|
| 今日训练清单 | `Views/Today/TodayView.swift` |
| 从库添加 | `Views/Today/AddFromLibrarySheet.swift` |
| 复制/模板 | `Views/Today/CopyTemplateSheet.swift` |
| 动作库 CRUD | `Views/Library/LibraryView.swift` |
| 模板管理 | `Views/Library/TemplatePanelView.swift` |
| 历史统计 | `Views/History/HistoryView.swift` |
| 种子数据 | `Resources/SeedCatalog.json` |
| 数据层 | `Models/` + `Repositories/` |
| 账号与同步 | `Views/Account/AccountView.swift` + `Services/` |

## 测试

`DailyTrainingManagerTests` 包含：

- `DateFormattingTests` — 日期工具
- `RepositoryTests` — 种子、会话、模板、统计（内存 SwiftData）
- `SyncSnapshotTests` — 同步计划与快照导入导出

## 同步种子数据

Web 版 `src/db/seed-catalog.ts` 更新后：

```bash
node scripts/sync-seed-catalog.mjs
```

## 架构

```
SwiftUI Views
  → Repositories（业务规则，对齐 Web *Repo.ts）
    → SwiftData（本地持久化）
  → Services（Auth / Sync → Backend API，可选）
```

## 账号与同步

- Tab「账号」打开登录 / 注册 / 同步
- 默认 API：`https://daily-training-manager.vercel.app`（见 `Services/APIClient.swift`）
- 连本地后端：在 target 的 Info.plist 增加 `APIBaseURL`，例如 `http://127.0.0.1:8080`（模拟器）或 `http://192.168.x.x:8080`（真机）
- 先启动 backend：`cd backend && go run ./cmd/server`
## 布局说明

- iPhone：`NavigationStack` 导航；模板列表点击进入详情
- iPad：`NavigationSplitView` 双栏；模板编辑以 Sheet 呈现

详细移植清单见 [`docs/ios-port-plan.md`](../docs/ios-port-plan.md)。  
TestFlight / App Store 发布见 [`ios/DEPLOYMENT.md`](DEPLOYMENT.md)。

## 图标与启动屏

- 资源位于 `DailyTrainingManager/Resources/Assets.xcassets`
- 重新生成：`python3 scripts/generate-ios-icons.py`（需 Pillow）
