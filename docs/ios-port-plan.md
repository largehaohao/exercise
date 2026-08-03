# Daily Training Manager — iOS 移植计划

**分支:** `cursor/ios-port-1730`  
**基准:** Web 版（Vite + React + TypeScript + Dexie/IndexedDB）  
**目标:** 将 Web 版全部功能移植为原生 iOS 应用

## 功能清单（需完整移植）

### 1. 今日训练（默认视图）

- [ ] 日期选择（默认今天，可切换其他日期）
- [ ] 进度显示：`已完成 n / m`
- [ ] 操作：`从库添加`、`复制/模板`
- [ ] 按一级分类分组的动作清单
- [ ] 每项：完成勾选、名称、备注、删除
- [ ] 拖拽排序（iOS 原生 `List` + `onMove` 或等价方案）
- [ ] **从库添加** 模态：选分类 → 按 `groupLabel` 分组多选 → 追加到当日（已存在项禁用，禁止重复）
- [ ] **复制/模板** 模态：复制历史日期 / 应用模板 / 保存当前日为模板；目标日已有内容时支持 **覆盖** 或 **追加**

### 2. 动作库

- [ ] 分类列表：增删改、排序
- [ ] 选中分类后按 `groupLabel` 展示动作
- [ ] 动作 CRUD：名称、分组标签、备注、删除
- [ ] 删除含动作的分类：确认后级联删除
- [ ] 模板库 Tab：分组展示模板及动作详情

### 3. 历史统计

- [ ] 汇总卡片：7 日 / 30 日平均完成率、训练天数、总完成项数
- [ ] 会话列表（新→旧）：日期、`n/m`、完成率进度条
- [ ] 点击条目跳转到对应日期的今日视图（可编辑）

### 4. 数据与持久化

- [ ] 本地存储（Core Data / SQLite / SwiftData，无后端、无账号）
- [ ] 首次启动写入内置种子数据（`src/db/seed-catalog.ts` 同等内容）
- [ ] 数据模型：`Category`、`Exercise`、`Session`、`SessionItem`、`Template`、`TemplateItem`
- [ ] `SessionItem` 快照 `name` / `categoryName` / `groupLabel`，`exerciseId` 可为空

### 5. 空态与错误

- [ ] 存储不可用：顶部持久提示，禁用写操作
- [ ] 今日为空：引导从库添加或复制/模板
- [ ] 分类为空：引导添加动作
- [ ] 危险操作前确认（删分类、删动作、覆盖今日列表）

## 技术选型（待确认）

| 方案 | 说明 |
|------|------|
| **SwiftUI + SwiftData**（推荐） | 原生体验、与 iOS 手势/列表排序契合 |
| React Native | 可部分复用 TypeScript 业务逻辑 |
| Capacitor | 快速包装现有 Web，但拖拽与原生感较弱 |

## 可复用的 Web 资产

- `src/db/types.ts` — 类型定义
- `src/db/seed-catalog.ts` — 种子数据（需转为 Swift 常量或 JSON）
- `src/db/*Repo.ts` — 仓库层业务规则参考
- `src/db/stats.ts` — 统计计算逻辑
- `src/lib/dates.ts` — 日期工具
- 各视图交互流程与验收标准见 `docs/superpowers/specs/2026-07-29-daily-training-design.md`

## 目录结构（建议）

```
ios/
  DailyTrainingManager/
    App/
    Models/
    Persistence/
    Repositories/
    Views/
      Today/
      Library/
      History/
    Resources/
      SeedCatalog.json
  DailyTrainingManager.xcodeproj
```

## 验收标准

与 Web 版 `docs/superpowers/specs/2026-07-29-daily-training-design.md` 中 Acceptance criteria 一致，另加：

- 符合 iOS Human Interface Guidelines（Tab 或 Navigation 替代桌面侧栏）
- 支持 iPhone（必要时 iPad 自适应）
- 离线可用，数据仅存本机
