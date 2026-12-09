# Plan 001: 修复测试基线（jsdom localStorage 缺失）

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 3053475..HEAD -- src/test/setup.ts vite.config.ts`
> If any in-scope file changed since this plan was written, compare the "Current state" excerpts against the live code before proceeding; on a mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: tests
- **Planned at**: commit `3053475`, 2026-12-09

## Why this matters

当前 `npm test` 128 测试中 23 个失败、6 个文件全红，全部死于 `Cannot read properties of undefined (reading 'clear')`（`localStorage.clear()`）。根因是测试环境未提供 localStorage：`src/test/setup.ts` 只加载了 jest-dom 与 fake-indexeddb，jsdom 环境下无 Storage 实现。没有绿基线，任何删除型计划（003/005）都无法证明"删后不破坏功能"。此计划只修测试装置，不动产品代码。

## Current state

- `src/test/setup.ts:1-2` —— 全部内容仅两行：
  ```ts
  import '@testing-library/jest-dom/vitest'
  import 'fake-indexeddb/auto'
  ```
- `vite.config.ts:31-35` —— `test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], globals: true }`
- 失败文件（advisor 实测 `npm test` tail）：`src/db/scopedDb.test.ts`(5)、`src/api/wechat.test.ts`(4)、`src/components/account/MembershipPanel.test.tsx`(6)、`src/components/AccountPanel.test.tsx`(6)、`src/components/AccountPanel.wechat.test.tsx`(1)、`src/components/account/WechatReturn.test.tsx`(1)，合计 23 failed / 105 passed。
- 失败点示例 `src/components/account/WechatReturn.test.tsx:12`：`localStorage.clear()` 抛 TypeError。
- 本机 `node -e "console.log(typeof localStorage)"` → `undefined`（Node 24 无 `--localstorage-file` 时不提供全局 localStorage）。
- 仓库约定：测试与源码同目录共置（`*.test.ts(x)`），setup 集中在 `src/test/setup.ts`。修复应只改该文件，匹配现有极简风格。

## Commands you will need

| Purpose | Command | Expected on success |
|---------|---------|---------------------|
| Tests (full) | `npm test` | exit 0, 40 files passed |
| Typecheck | `npx tsc -b` | exit 0 |
| Drift check | `git diff --stat 3053475..HEAD -- src/test/setup.ts vite.config.ts` | (see above) |

## Scope

**In scope** (the only files you should modify):
- `src/test/setup.ts`

**Out of scope** (do NOT touch):
- `vite.config.ts` —— 除非 Step 2 证明 setup 方案不可行且已触发 STOP；不要顺手改 environment/globals。
- 任何 `*.test.*` 文件 —— 不要通过删 `localStorage.clear()` 调用绕过，应在 setup 层统一提供。
- `package.json` —— 不要新增依赖（不装 jsdom-localstorage 等）；优先用 Node/jsdom 已有能力或手写最小 Storage stub。

## Git workflow

- Branch: `advisor/001-fix-test-baseline`
- Commit: conventional commits，例：`test: provide localStorage stub for jsdom suite`
- Do NOT push or open a PR unless instructed.

## Steps

### Step 1: 复现并确认失败签名

Run: `npm test 2>&1 | grep -E "FAIL|Test Files|Tests "` → 应见 6 failed files / 23 failed tests，与 Current state 一致。
**Verify**: 输出含 `localStorage` 相关 TypeError；若失败集合不同（如产品逻辑失败），STOP。

### Step 2: 在 setup.ts 提供 localStorage/sessionStorage

在 `src/test/setup.ts` 现有两行 import 之后追加最小内存 Storage 实现并挂到 `globalThis`（同时满足 `localStorage` 与 `sessionStorage` 引用）。要求：
- 实现 `getItem/setItem/removeItem/clear/key/length` 语义，value 强制转 string，缺失键返回 `null`。
- 仅在 `globalThis.localStorage` 为 undefined 时安装，不覆盖已有实现。
- `sessionStorage` 同理（独立存储实例）。
优先手写 stub（约 25 行，无新依赖）；若 jsdom 本应提供但被覆盖，检查 stub 是否误覆盖——先 `console.log(typeof localStorage)` 在测试中验证。

**Verify**: `npm test -- src/db/scopedDb.test.ts src/api/wechat.test.ts` → 两文件全绿。

### Step 3: 全量回归

Run: `npm test` → 期望 40 passed files / 128 passed tests；`npx tsc -b` → exit 0。
**Verify**: 两条命令均 exit 0。若仍有失败且与 localStorage 无关，记录失败签名并 STOP（可能是既存逻辑问题，超出本计划）。

## Test plan

- 不新增测试文件；以现有 23 个失败测试转绿为验收。
- 结构范本：`src/test/setup.ts` 现有极简 setup，追加代码须带一行注释说明用途（对齐文件内英文注释风格）。

## Done criteria

- [ ] `npm test` exits 0（40 files passed）
- [ ] `npx tsc -b` exits 0
- [ ] `git status --porcelain` 仅显示 `src/test/setup.ts` 修改（+ `plans/README.md` 状态更新）
- [ ] 未新增依赖、未改产品代码

## STOP conditions

- 失败签名与 localStorage 无关（出现断言/逻辑失败）→ STOP 并报告完整失败输出。
- 修复需改 `vite.config.ts` 或新增 npm 依赖才能通过 → STOP，先报告方案再动手。
- `src/test/setup.ts` 内容与 Current state excerpts 不符 → STOP（drift）。

## Maintenance notes

- 后续删除型计划（003 死导出、005 CSS 收敛）全部以本计划修绿的基线为门禁；基线再红先回此处。
- 若将来 Node/jsdom 升级自带 Storage，本 stub 的"仅 undefined 时安装"守卫可自动退场，届时整段删除。
