# 每日训练

本地优先的每日训练管理应用，支持可选的云端账号与训练数据同步。

## 服务划分

| 服务 | 目录 | 职责 |
|------|------|------|
| **Web** | 仓库根目录（`src/`） | 前端页面与 IndexedDB 本地数据 |
| **iOS** | [`ios/`](ios/) | SwiftUI 组件与 SwiftData 本地数据 |
| **Backend** | [`backend/`](backend/) | 账户管理、训练数据快照同步（Go Gin + SQLite） |

未登录时行为与原先一致：数据仅存本地。登录后可推送/拉取整库快照（last-write-wins）。

## 功能

### 今日训练

- 按日期查看与编辑训练清单
- 从动作库添加项目（支持分类全选）
- 勾选完成、备注、拖拽排序
- 复制历史某天 / 套用模板 / 保存为模板
- 批量选择删除
- 侧栏「今日」始终回到当天

### 动作库

- **动作管理**：分类与动作 CRUD，分类可拖拽排序
- **模板管理**：双栏布局，创建可复用动作组合；详情按组别展示；支持应用到今天、编辑、复制、删除

### 历史统计

- 近 7 日 / 30 日完成率、训练天数等统计
- 训练记录列表，可跳转某日或删除记录
- 近期进度图表

### 账号与同步

- 注册 / 登录（JWT）
- 整库快照同步：分类、动作、会话、模板
- 冲突时可选「使用云端」或「覆盖云端」
- Web 微信登录及已有账号绑定（需配置审核通过的网站应用）
- 月会员 ¥10 / 年会员 ¥200，一次购买、手动续费；Web 微信 Native 支付，iOS 只读状态
- 真实售卖默认关闭，在线私教和更多模板库暂未开放；见[接入与本地模拟说明](docs/wechat-membership-operations.md)

## 技术栈

- **Web:** React 19 + TypeScript + Vite 6 + Dexie.js
- **iOS:** SwiftUI + SwiftData（见 [`ios/README.md`](ios/README.md)）
- **Backend:** Go + Gin + SQLite（见 [`backend/README.md`](backend/README.md)）

## 快速开始

### 1. Backend

```bash
cd backend
go run ./cmd/server
```

默认监听 [http://localhost:8080](http://localhost:8080)。环境变量：`PORT`、`JWT_SECRET`、`DB_PATH`。

### 2. Web

```bash
npm install
npm run dev
```

开发服务器默认 [http://localhost:5174](http://localhost:5174)。可选：`VITE_API_BASE_URL=http://localhost:8080`。

侧栏底部「账号与同步」进行注册/登录与同步。

### 3. iOS

```bash
open ios/DailyTrainingManager.xcodeproj
```

模拟器默认 API：`http://localhost:8080`。Tab「账号」打开登录与同步。详见 [`ios/README.md`](ios/README.md)。

## 脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动 Web 开发服务器 |
| `npm run build` | 类型检查并构建生产包 |
| `npm run preview` | 预览生产构建 |
| `npm run test` | 运行 Web 测试 |
| `cd backend && go test ./...` | 运行 Backend 测试 |
| `cd backend && go run ./cmd/server` | 启动 Backend |

## 项目结构

```
src/                 # Web
├── api/             # HTTP 客户端（auth / sync）
├── sync/            # 快照导入导出与同步编排
├── components/      # UI 组件
├── db/              # IndexedDB 模型、仓库、种子数据
├── views/           # 页面级视图
backend/             # Go Gin API
ios/                 # SwiftUI 应用
```

## 联调验收清单

1. 启动 backend，再启动 Web（或 iOS 模拟器）
2. 注册新用户 → 自动或手动同步 → 本地种子/训练数据上传成功
3. 另一客户端（或清库后）登录同一账号 → 拉取到相同数据
4. 两端先后修改后同步 → 较新一侧胜出；若出现冲突提示，可选使用云端或覆盖云端
5. 退出登录后本地数据仍可用；未登录时不发起网络请求

## 数据说明

- 首次打开会自动写入预设动作分类与动作（见 `src/db/seed-catalog.ts`）
- 训练记录中的动作名称、分类、组别以快照形式保存
- 云端同步为整库 JSON 快照，ID 按客户端本地整数保存；不做细粒度字段合并
- 添加短信登录支持, 后续支持wechat 登录

## License

Private project.
