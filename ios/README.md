# Daily Training Manager — iOS

原生 iOS 版（SwiftUI + SwiftData），移植自 Web 版全部功能。

## 要求

- Xcode 15+（推荐 Xcode 16）
- iOS 17.0+
- 可选：[XcodeGen](https://github.com/yonaskolb/XcodeGen) 用于从 `project.yml` 生成工程

## 快速开始

### 方式 A：XcodeGen（推荐）

```bash
cd ios
xcodegen generate
open DailyTrainingManager.xcodeproj
```

在 Xcode 中选择 **DailyTrainingManager** scheme，运行到模拟器或真机。

### 方式 B：手动创建 Xcode 工程

1. 在 Xcode 中新建 **App** 项目，Interface 选 SwiftUI，Storage 选 SwiftData
2. 将 `DailyTrainingManager/` 下所有 Swift 文件与 `Resources/SeedCatalog.json` 拖入工程
3. 部署目标设为 iOS 17.0，Bundle ID 自定

## 功能对照

| Web 功能 | iOS 实现 |
|---------|---------|
| 今日训练清单 | `Views/Today/TodayView.swift` |
| 从库添加 | `Views/Today/AddFromLibrarySheet.swift` |
| 复制/模板 | `Views/Today/CopyTemplateSheet.swift` |
| 动作库 CRUD | `Views/Library/LibraryView.swift` |
| 模板管理 | `Views/Library/TemplateLibraryView` |
| 历史统计 | `Views/History/HistoryView.swift` |
| 种子数据 | `Resources/SeedCatalog.json` |
| 数据层 | `Models/` + `Repositories/` |

## 同步种子数据

Web 版 `src/db/seed-catalog.ts` 更新后，可手动同步 JSON，或运行：

```bash
node scripts/sync-seed-catalog.mjs
```

## 架构

```
SwiftUI Views
  → Repositories（业务规则，对齐 Web *Repo.ts）
    → SwiftData（本地持久化）
```

## 已知限制 / 后续改进

- 动作库编辑目前支持新建与删除；重命名/改分组可通过后续迭代补齐
- 分类删除暂未二次确认（Web 版有 confirm）
- 需在 macOS + Xcode 环境编译运行（本仓库 CI 未包含 iOS 构建）

详细移植清单见 [`docs/ios-port-plan.md`](../docs/ios-port-plan.md)。
