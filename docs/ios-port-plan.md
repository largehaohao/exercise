# Daily Training Manager — iOS 移植计划

**分支:** `cursor/ios-port-1730`  
**基准:** Web 版（Vite + React + TypeScript + Dexie/IndexedDB）  
**目标:** 将 Web 版全部功能移植为原生 iOS 应用

## 功能清单（需完整移植）

### 1. 今日训练（默认视图）

- [x] 日期选择（默认今天，可切换其他日期）
- [x] 进度显示：`已完成 n / m`
- [x] 操作：`从库添加`、`复制/模板`
- [x] 按一级分类分组的动作清单
- [x] 每项：完成勾选、名称、备注、删除
- [x] 拖拽排序（List `onMove` / EditButton）
- [x] **从库添加** 模态：选分类 → 按 `groupLabel` 分组多选 → 追加到当日（已存在项禁用，禁止重复）
- [x] **复制/模板** 模态：复制历史日期 / 应用模板 / 保存当前日为模板；目标日已有内容时支持 **覆盖** 或 **追加**

### 2. 动作库

- [x] 分类列表：增删、排序
- [x] 选中分类后按 `groupLabel` 展示动作
- [x] 动作增删（新建名称 + 分组）
- [ ] 动作/分类重命名与完整编辑 UI
- [ ] 删除含动作的分类：确认后级联删除
- [x] 模板库 Tab：分组展示模板及动作详情

### 3. 历史统计

- [x] 汇总卡片：7 日 / 30 日平均完成率、训练天数、总完成项数
- [x] 会话列表（新→旧）：日期、`n/m`、完成率进度条
- [x] 点击条目跳转到对应日期的今日视图（可编辑）

### 4. 数据与持久化

- [x] 本地存储（SwiftData，无后端、无账号）
- [x] 首次启动写入内置种子数据（`SeedCatalog.json`）
- [x] 数据模型：`Category`、`Exercise`、`TrainingSession`、`SessionItem`、`WorkoutTemplate`
- [x] `SessionItem` 快照 `name` / `categoryName` / `groupLabel`，`exercise` 可为空

### 5. 空态与错误

- [x] 今日为空：引导从库添加
- [x] 分类为空 / 无模板：ContentUnavailableView
- [x] 部分危险操作确认（覆盖列表、删除记录/模板）
- [ ] 存储不可用时的全局禁用（SwiftData 初始化失败会直接 fatalError）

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
    App/ContentView.swift
    Models/
    Persistence/
    Repositories/
    Views/{Today,Library,History,Components}/
    Resources/SeedCatalog.json
  project.yml          # XcodeGen 配置
  README.md
scripts/sync-seed-catalog.mjs
```

## 验收标准

与 Web 版 `docs/superpowers/specs/2026-07-29-daily-training-design.md` 中 Acceptance criteria 一致，另加：

- 符合 iOS Human Interface Guidelines（Tab 或 Navigation 替代桌面侧栏）
- 支持 iPhone（必要时 iPad 自适应）
- 离线可用，数据仅存本机
