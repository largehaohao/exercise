# 每日训练

本地优先的每日训练管理应用。Web 与 iOS 各自持有完整的本地数据层，云端账号与整库快照同步为可选项——不登录时功能完全可用，也不会发起网络请求。

## 服务划分

| 服务 | 目录 | 职责 |
|------|------|------|
| **Web** | 仓库根目录（`src/`） | React 页面 + IndexedDB 本地数据 |
| **iOS** | [`ios/`](ios/) | SwiftUI 页面 + SwiftData 本地数据 |
| **Backend** | [`backend/`](backend/) | 账户、短信验证码、会员订单、整库快照同步（Go Gin + SQLite / Turso） |

三端共享同一套 REST API、同一份动作种子目录（`src/db/seed-catalog.ts` → `ios/.../SeedCatalog.json`）与同一套运动配色令牌（`tokens.css` ↔ iOS `AppTheme`）。

## 功能

### 今日训练（工作台）
- 按日期查看与编辑训练清单，周条一眼看出每天的安排与完成度
- 从动作库添加项目（支持分类全选）
- 勾选完成、备注自动保存（行内标记「已保存」并播报给 VoiceOver）、拖拽排序
- 复制历史某天 / 套用模板 / 保存为模板；复制与套用前会预览来源、条数、当天已有因而会跳过的项目
- 批量选择删除
- 键盘：`←` / `→` 切换日期（输入框与打开的弹窗会让出按键）
- 侧栏「今日」始终回到当天

### 动作库
- **动作管理**：分类与动作 CRUD，分类可拖拽排序
- **模板管理**：双栏布局，创建可复用动作组合；详情按组别展示；支持应用到今天、编辑、复制、删除

### 历史统计
- 近 7 日 / 30 日完成率、训练天数等统计
- 进度图表把「计划」与「完成」分开表达：柱高为当天计划条数，填充为完成条数；未安排训练的日期显示为「未安排训练」而非 0%
- 训练记录列表，可跳转某日或删除记录

### 账号与同步
- 注册 / 登录（用户名密码，JWT）
- **短信验证码登录**：手机号 + 6 位验证码，无需记住密码；后端默认 `SMS_PROVIDER=mock`（验证码打印在服务端日志），生产切换 `aliyun`
- 微信网站应用登录与已有账号绑定（需配置审核通过的网站应用）
- 个人资料：昵称、头像上传（JPEG / PNG / WebP，最大 2MB，存于数据库，无盘主机也能持久）
- 整库快照同步：分类、动作、会话、模板；冲突时可选「使用云端」或「覆盖云端」
- 本机 JSON 备份导入 / 导出（不依赖账号）

### 会员
- 月会员 ¥10 / 年会员 ¥200，一次购买、到期手动续费，不自动扣款
- Web 微信 Native 支付；iOS 只读会员状态
- 真实售卖默认关闭，在线私教与更多模板库暂未开放；见[接入与本地模拟说明](docs/wechat-membership-operations.md)

### 设计与可访问性
- 深色运动配色，Web 与 iOS 共用同一组语义令牌（`tokens.css`、`DESIGN.md`）
- 完成度按组别分段呈现，段宽对应该组动作条数（12 条的腿和 2 条的腿不再等长）
- 格式底线：正文最小 12px、可点区域最小 44px、内容列居中 1080px、日期工具栏吸顶
- 尊重 `prefers-reduced-motion`（动效静止）与 `forced-colors`（圆点 / 分段 / 堆叠仍可读）
- 状态进入无障碍名称：周条圆点、进度分段、空状态都会说明自己指的是哪一天（今天 / 未来 / 过去）

## 技术栈

- **Web:** React 19 + TypeScript + Vite 6 + Dexie.js（IndexedDB）
- **iOS:** SwiftUI + SwiftData，iOS 17+（见 [`ios/README.md`](ios/README.md)）
- **Backend:** Go 1.25 + Gin + SQLite，可切换 Turso / libSQL（见 [`backend/README.md`](backend/README.md)）

## 环境要求

| 工具 | 版本 |
|------|------|
| Node.js | **22 LTS**（`npm run test` 在 Node 26 下会因 Node 内置 `localStorage` 遮蔽 jsdom 而失败） |
| Go | 1.25+ |
| Xcode | 15+（推荐 16），iOS 17.0+ |

## 快速开始

### 1. Backend

```bash
cd backend
go run ./cmd/server
```

默认监听 [http://localhost:8080](http://localhost:8080)。常用环境变量：`PORT`、`JWT_SECRET`、`DB_PATH`、`SMS_PROVIDER`。

### 2. Web

```bash
npm install
npm run dev
```

开发服务器默认 [http://localhost:5174](http://localhost:5174)（`strictPort`）。可选：`VITE_API_BASE_URL=http://localhost:8080`。

侧栏底部「账号与同步」进行注册 / 登录与同步。

### 3. iOS

```bash
open ios/DailyTrainingManager.xcodeproj
```

默认 API 为线上地址 `https://daily-training-manager.vercel.app`；连本地后端时在 target 的 Info.plist 增加 `APIBaseURL`（如 `http://192.168.x.x:8080`，模拟器可用 `http://127.0.0.1:8080`）。Tab「账号」打开登录与同步。详见 [`ios/README.md`](ios/README.md)。

## 脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动 Web 开发服务器 |
| `npm run build` | 类型检查、构建生产包并打包 Worker |
| `npm run preview` | 预览生产构建 |
| `npm run test` | 运行 Web 测试（vitest） |
| `npm run test:watch` | 监听模式 |
| `cd backend && go test ./...` | 运行 Backend 测试 |
| `cd backend && go run ./cmd/server` | 启动 Backend |
| `node scripts/sync-seed-catalog.mjs` | 把 Web 种子目录同步到 iOS `SeedCatalog.json` |
| `python3 scripts/generate-xcodeproj.py` | 重新生成 Xcode 工程 |
| `python3 scripts/generate-ios-icons.py` | 重新生成 iOS 图标（需 Pillow） |

## 项目结构

```
src/                     # Web
├── api/                 # HTTP 客户端（auth / billing / sync / wechat）
├── sync/                # 快照导入导出、同步编排、自动同步、本机备份
├── components/          # UI 组件（today / library / history / account）
├── db/                  # IndexedDB 模型、仓库、变更通知、种子数据
├── lib/                 # 日期、格式化、手机号校验、错误边界
├── views/               # 页面级视图（Today / Library / History）
├── styles.css           # 基础组件样式
└── sport.css            # 工作台格式层（覆盖在基础样式之上）
tokens.css               # 设计令牌别名，与 iOS AppTheme 对齐
daily-training-workbench.html  # 工作台格式的可运行原型
backend/                 # Go Gin API
ios/                     # SwiftUI 应用
docs/                    # 设计与运营文档
scripts/                 # 种子同步、工程与图标生成、部署打包
```

## 测试

```bash
npm run test                        # Web：36 个文件 / 123 个用例
cd backend && go test ./...         # Backend：auth / billing / config / db / features / sync / wechat
cd ios && xcodebuild test -scheme DailyTrainingManager -destination 'platform=iOS Simulator,name=iPhone 15'
```

iOS 的 `AuthService` 网络与 Keychain 集成用例依赖真实后端与模拟器钥匙串（`-34018`），在无后端环境下会失败，不代表 UI 回归。

## 部署

- **Web + Backend**：Vercel 双服务（见 `vercel.json`）。`frontend` 为 Vite 站点，`backend` 为 Go 服务，`/api/*` 由 rewrite 转发到后端。
- **数据库**：无持久盘的主机（含 Vercel）设置 `TURSO_DATABASE_URL` 与 `TURSO_AUTH_TOKEN` 改用 Turso / libSQL；否则使用 `DB_PATH` 指向的本地 SQLite。
- **微信登录与支付**：默认全部关闭，需按 [`backend/.env.example`](backend/.env.example) 与 [运营说明](docs/wechat-membership-operations.md) 配置审核通过的应用与 APIv3 证书。
- **iOS**：TestFlight / App Store 见 [`ios/DEPLOYMENT.md`](ios/DEPLOYMENT.md)。

## CI

[`.github/workflows/ios.yml`](.github/workflows/ios.yml) 在 `main` 与 `cursor/**` 推送、以及涉及 `ios/**` 的 PR 上，用 Xcode 15.4 构建并运行 iOS 测试。

## 联调验收清单

1. 启动 backend，再启动 Web（或 iOS 模拟器）
2. 注册新用户（用户名密码或短信验证码）→ 自动或手动同步 → 本地种子 / 训练数据上传成功
3. 另一客户端（或清库后）登录同一账号 → 拉取到相同数据
4. 两端先后修改后同步 → 较新一侧胜出；若出现冲突提示，可选使用云端或覆盖云端
5. 退出登录后本地数据仍可用；未登录时不发起网络请求
6. 上传头像 → 另一客户端登录后能看到同一头像

## 数据说明

- 首次打开会自动写入预设动作分类与动作（见 `src/db/seed-catalog.ts`）
- 训练记录中的动作名称、分类、组别以快照形式保存，删除动作不会破坏历史记录
- 云端同步为整库 JSON 快照，ID 按客户端本地整数保存；不做细粒度字段合并
- 每个登录账号使用独立的本地数据库（`src/db/scopedDb.ts`），切换账号不串数据

## 相关文档

- [`DESIGN.md`](DESIGN.md) — 设计系统与令牌
- [`UX-CONTRACT.md`](UX-CONTRACT.md) — 交互契约与审计清单
- [`docs/wechat-membership-operations.md`](docs/wechat-membership-operations.md) — 微信登录 / 支付接入与本地模拟
- [`docs/ios-port-plan.md`](docs/ios-port-plan.md) — iOS 移植清单
- [`docs/superpowers/`](docs/superpowers/) — 历史设计与实现计划

## License

Private project.
