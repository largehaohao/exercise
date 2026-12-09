# Plan 003: 删除未用导出与死钩子

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 3053475..HEAD -- src/lib/errors.tsx src/lib/dbStatus.ts src/lib/dates.ts src/db/seed-catalog.ts src/db/types.ts src/db/database.ts src/db/scopedDb.ts src/api/wechat.ts src/api/billing.ts src/api/sync.ts src/sync/snapshot.ts src/sync/useAutoSync.ts src/sync/runSync.ts src/components/history/StatsCards.tsx`
> If any in-scope file changed since this plan was written, compare the "Current state" excerpts against the live code before proceeding; on a mismatch, treat it as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/001-fix-test-baseline.md
- **Category**: tech-debt
- **Planned at**: commit `3053475`, 2026-12-09

## Why this matters

`tsconfig.app.json` 开了 `noUnusedLocals/noUnusedParameters`，却不查未用的 **export**——模块对外声明了一批从未被导入的钩子与类型。它们误导阅读者与 AI 协作者以为有公开 API（如 `useReportError`），且每次重构都要无谓地维护签名。本计划删除经 prod+test 双零引用核实的导出（函数体一并删，纯类型导出只删声明），期望测试保持全绿。

## Current state

Advisor 用脚本对全部 `export function|const|class|interface|type|enum` 核实「prod 引用数 / test 引用数」（定义文件自身除外）：

**A 组 — 真死代码（prod=0 且 test=0，整段删除）：**
- `src/lib/errors.tsx:101-107` `useReportError()`、`:118-124` `useReportSuccess()` —— 仅定义文件自现。**勿删同文件** `useReportUndo`（134 行附近，`src/views/TodayView.tsx` 在用）与 `useMutation`（多文件在用）、`ErrorProvider`。
- `MutationResult<T>` 类型在 `useMutation` 返回类型中被引用——删导出关键字即可（保留 `type MutationResult<T> = ...` 非导出声明），或将返回类型内联。**注意不要删类型本体**：`useMutation` 的 `Promise<MutationResult<T>>` 仍需要它。
- 纯类型导出（只删 `export` 关键字或整行声明，须确认同文件内无人引用同一类型——若同文件有引用则仅去关键字）：
  `DbStatus`（`src/lib/dbStatus.ts`，同文件仅 `dbUnavailableMessage` 导出在用，`src/App.tsx:11`）、`SeedCategory`（`src/db/seed-catalog.ts`）、`TemplateItem`（`src/db/types.ts`）、`Meta`（`src/db/database.ts`）、`Capabilities`（`src/api/wechat.ts`）、`Plan`（`src/api/billing.ts`）、`SyncSnapshot`、`PutSyncResult`（`src/api/sync.ts`）、`SyncPlan`（`src/sync/snapshot.ts`）、`RunSyncResult`（`src/sync/runSync.ts`）、`AggregateStats`（`src/components/history/StatsCards.tsx`）。

**B 组 — test 在用，保留勿删**（`test_refs≥1`，删需改测试，不在本计划）：
`isYmd`（`src/lib/dates.ts`，test 1 处）、`dbNameForUser`（`src/db/scopedDb.ts`，test 1 处）、`shouldHoldAutoSync`（`src/sync/useAutoSync.ts`，test 1 处）。

约定：仓库用具名导出、`.tsx` 内类型与组件同文件；删除遵循最小 diff——能只去 `export` 就不搬移代码。

## Commands you will need

| Purpose | Command | Expected on success |
|---------|---------|---------------------|
| Typecheck | `npx tsc -b` | exit 0（无导出缺失错误） |
| Tests | `npm test` | exit 0（001 后基线全绿） |
| Ref check | `grep -rn "useReportError\|useReportSuccess" src/` | 无匹配（定义与引用全消失） |

## Scope

**In scope** (the only files you should modify):
- `src/lib/errors.tsx`（删两钩子函数；`MutationResult` 仅去 export）
- `src/lib/dbStatus.ts`, `src/db/seed-catalog.ts`, `src/db/types.ts`, `src/db/database.ts`, `src/api/wechat.ts`, `src/api/billing.ts`, `src/api/sync.ts`, `src/sync/snapshot.ts`, `src/sync/runSync.ts`, `src/components/history/StatsCards.tsx`（仅删/去导出列明类型）

**Out of scope** (do NOT touch):
- B 组三导出（`isYmd`/`dbNameForUser`/`shouldHoldAutoSync`）
- `useMutation`/`useReportUndo`/`ErrorProvider` 实现与签名
- 任何调用点逻辑、测试文件

## Git workflow

- Branch: `advisor/003-remove-dead-exports`
- Commit: `refactor(web): remove unused exports (useReportError/useReportSuccess, dead types)`
- Do NOT push or open a PR unless instructed.

## Steps

### Step 1: 删 errors.tsx 两死钩子

删除 `useReportError`（101–107）与 `useReportSuccess`（118–124）整函数；`MutationResult`（130 行）仅删 `export` 关键字。
**Verify**: `npx tsc -b` exit 0；`grep -rn "useReportError\|useReportSuccess" src/` 无匹配；`grep -n "useReportUndo\|useMutation" src/lib/errors.tsx` 仍在。

### Step 2: 逐文件删纯类型死导出

按 Current state A 组清单逐个处理：同文件内无引用 → 删整行声明；同文件内有引用 → 仅删 `export ` 前缀。每次处理一个文件后跑 typecheck，避免错误堆叠难定位（例如 `Plan` 若在 `billing.ts` 内被 `OrderCheckout` 之外的同文件代码引用，须先 grep 确认）。
**Verify**: 每文件后 `npx tsc -b` exit 0；最终 `grep -rn "export type DbStatus\|export interface DbStatus\|export type SeedCategory\|export type TemplateItem" src/` 无匹配（以实际声明形态为准）。

### Step 3: 全量回归

Run: `npm test` → exit 0；`npx tsc -b` → exit 0；`npm run build` → exit 0（构建含 `prepare-sites-worker.mjs`，确认未误伤）。
**Verify**: 三命令均 exit 0；失败集合不得新增。

## Test plan

- 无新测试。验收 = 全量测试保持 001 修绿后的全绿；任何测试文件被迫修改 = STOP（说明误删了 test 在用导出）。

## Done criteria

- [ ] `grep -rn "useReportError\|useReportSuccess" src/` 无匹配
- [ ] A 组全部类型导出已删/去 export（逐个 grep 核对清单）
- [ ] `npm test` / `npx tsc -b` / `npm run build` 均 exit 0
- [ ] `git diff --stat` 文件 ⊆ Scope；B 组三导出未动

## STOP conditions

- 任一待删符号在当前 HEAD 出现真实引用（prod 或 test ≥1）→ 该符号 STOP 跳过并报告，其余可继续。
- `useMutation` 返回类型因删 `export` 报错 → 改为保留非导出类型声明后重试；仍报错则 STOP。
- 测试新增失败 → STOP，`git checkout -- <file>` 回滚该文件后报告。

## Maintenance notes

- 可考虑后续给 CI 加 `ts-prune` 类检查防复发（本计划不引入新依赖，仅提示）。
- 若未来新增公开钩子API，记得在本文件添加真实调用点，勿只留导出。
