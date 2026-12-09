# Plan 005: 收敛双层 CSS（删除 sport.css 对 styles.css 的重复覆盖）

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 3053475..HEAD -- src/styles.css src/sport.css src/main.tsx tokens.css`
> If any in-scope file changed since this plan was written, compare the "Current state" excerpts against the live code before proceeding; on a mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: L
- **Risk**: MED
- **Depends on**: plans/001-fix-test-baseline.md, plans/003-remove-dead-exports.md
- **Category**: perf / tech-debt
- **Planned at**: commit `3053475`, 2026-12-09

## Why this matters

前端样式是双层叠加：`src/styles.css`（4392 行，90K）是基础层，`src/sport.css`（4837 行，142K）是后加载的「sport 覆盖层」，构建产物 CSS 达 156K。两文件有 88 个同名选择器，`styles.css` 内部甚至同选择器重复定义 3 次（如 `.today-progress-card` 出现在 498/3125/3690 行）。结果是：改一处视觉要猜哪层生效、死规则（如已被新标记取代的旧进度条）永久沉积、每次加载多传几十 KB 本可删除的 CSS。本计划把 sport.css 的最终生效值回写 styles.css、删掉死规则与被覆盖的旧值，并删除 sport.css 文件——但必须以全绿测试 + 截图对比为门禁，逐块核对，不许整文件盲删。

## Current state

- `src/main.tsx:3-4` imports（顺序决定覆盖）：
  ```ts
  import './styles.css'
  import './sport.css'
  ```
- `src/sport.css:3` 自述：`/* This layer preserves the established component CSS and remaps its semantic roles. */` —— 即 sport.css 的职责是 remap 语义角色 ≠ 一无是处，删除前必须将其生效值合并回 styles.css。
- `src/styles.css:3`：`@import '../tokens.css';`（tokens.css 勿动，见 plans/README 「rejected」）。
- `src/components/account/account.css`（155 行，由 `MembershipPanel.tsx:15` 局部 import）与本计划无关，勿碰。
-  dist 产物：`dist/assets/index-*.css` 156,261 bytes（advisor 实测）。
- Advisor 粗扫「CSS 类不在 tsx 中出现」约 61 个（如 `account-actions`、`chart-card`、`today-progress-track`），但多为动态拼接，**必须逐个核对后才能删**，例如：
  - `plan-${state}`（`WeekDateStrip`）生成 `plan-done/plan-partial/...` → 在用，保留。
  - `toast-${toast.kind}`（`src/lib/errors.tsx:69`）生成 `toast-success` → 在用，保留。
  - `lv-${level}` heatmap 生成 `lv-zero/lv-low/...` → 保留。
  - 真死候选（tsx 中完全无拼接痕迹）：`ghost-btn`、`empty-ctas`、`export-csv-btn`、`repeat-last-btn`、`top-search-btn`、`poster-export-btn` 等，须以 Step 2 脚本输出逐项确认。
- 历史旁证：`.workbuddy-ai/memory/2026-11-05.md` 记载「all new styling appended as a final override layer in src/sport.css (never edit base styles.css — it has many duplicate override blocks)」——本计划正是要还清这笔以覆盖块堆叠的债。
- `DESIGN.md`/`UX-CONTRACT.md` 为样式契约（plan-aware week dots、per-group segments 等），合并时以最终渲染为准，契约语义不得变。

## Commands you will need

| Purpose | Command | Expected on success |
|---------|---------|---------------------|
| Typecheck | `npx tsc -b` | exit 0 |
| Tests | `npm test` | exit 0（001 后全绿） |
| Build | `npm run build` | exit 0；记 dist css 大小与删前对比 |
| Dead-class scan | `python3 scripts/_css_scan.py`（Step 2 临时创建，Step 5 删除）见 Steps | 输出候选清单供逐项核 |

## Scope

**In scope** (the only files you should modify):
- `src/styles.css`
- `src/sport.css`（最终文件删除）
- `src/main.tsx`（删 `import './sport.css'` 一行）

**Out of scope** (do NOT touch):
- `tokens.css`、`src/components/account/account.css`、任何 `.tsx` 组件、任何测试
- `DESIGN.md`/`UX-CONTRACT.md` 正文（合并以渲染不变为界，不改契约文字；如契约与现状矛盾记入 STOP 报告）

## Git workflow

- Branch: `advisor/005-css-consolidation`
- Commit style: `style(web): consolidate sport.css overrides into styles.css`（可分多 commit：先回写值、后删文件）
- Do NOT push or open a PR unless instructed.

## Steps

### Step 1: 基线快照

```bash
npm run build && ls -l dist/assets/*.css
npx tsc -b && npm test   # 须全绿（001 已落地）；不全绿 → STOP，先做 001
```
用无头 Chrome 或 `npm run preview` 在 1440/390 视口对 今日/动作库/历史 三页各截图存档（亮/暗各一），作为合并后对比基线。
**Verify**: 记录 dist css 字节数 + 6 张基线截图路径；测试全绿。

### Step 2: 生成死规则候选并逐个核（先不删）

写临时脚本逻辑（或用 grep 组合）：提取 styles+sport 全部类名，与 src/**/*.tsx 及 index.html 文本比对，特别检查模板字面量拼接（`` `plan-${...}` ``、`` `toast-${...}` ``、`lv-${...}`、`` `${cond ? ' x' : ''}` ``）。输出真死清单（预期约 10–20 条），逐条在 tsx 中 grep 类名与前缀确认。
**Verify**: 清单每条有 grep 证据（类名全名与可疑前缀均无命中）；存疑项先保留并标注，不进删除集。

### Step 3: 把 sport.css 生效值回写 styles.css

按选择器逐个的原则：sport.css 中与 styles.css 同名的选择器（88 重叠 + 仅 sport 独有选择器），把 sport 的声明合并进 styles.css 对应规则；styles.css 内同选择器重复定义（后定义覆盖先定义，如 `.today-progress-card` 498/3125/3690），只保留最终生效声明集（注意含 `!important` 与媒体查询范围，按层叠原文保留相对顺序）。仅 styles 独有且仍在用的规则原样保留；Step 2 真死规则从两文件同步删除。
合并期间 `main.tsx` 保持双 import（styles 值已 = sport 值，双载无害），每处理约 500 行跑一次 `npm test` + 截图比对。
**Verify**: 每批后测试全绿、截图与基线无视觉差异（像素级无关紧要差异需逐条说明）。

### Step 4: 断开 sport.css

- 删除 `src/main.tsx` 的 `import './sport.css'` 行。
- `git rm src/sport.css`（确认合并完整后）。
**Verify**: `npx tsc -b` exit 0、`npm test` 全绿、`npm run build` exit 0；dist css 总大小 < 156,261（记录新值，应显著下降）；三页截图与基线一致。

### Step 5: 清扫与回归

- 删除 Step 2 临时脚本（若创建在 scripts/ 下）与基线截图临时文件（勿提交）。
- `grep -rn "sport.css" src/ index.html vite.config.ts` → 无匹配（`src/sport.css:211` 注释随文件删除一并消失，正常）。
**Verify**: `git diff --stat` 文件 ⊆ Scope（+ 至多一个 feat 分支截图附件不入仓时不计）；`npm test` 全绿。

## Test plan

- 无新测试。验收 = 现有 128 测试全绿 + 三页双视口截图与基线一致 + dist css 缩小并记录数值。
- 结构范本：现有 `TodayView.test.tsx` 的 class 断言（如 `plan-done`）即合并不可破坏的契约点，合并后必跑。

## Done criteria

- [ ] `src/sport.css` 已删除，`src/main.tsx` 无 sport.css import
- [ ] `npm test` / `npx tsc -b` / `npm run build` 均 exit 0
- [ ] dist css 字节数 < 156,261 且已记录（`ls -l dist/assets/*.css` 输出入 PR 描述）
- [ ] 三页截图与基线一致（亮/暗 × 1440/390）
- [ ] Step 2 真死清单每条有 grep 证据存档于 PR 描述

## STOP conditions

- 001 未落地（测试非全绿）→ STOP，不得在红基线上合并。
- 任一选择器合并后截图出现非预期视觉差异且无法按层叠规则解释 → 回滚该批合并，STOP 并报告选择器+差异截图。
- 发现契约文档（DESIGN.md/UX-CONTRACT）与当前渲染矛盾（如文档要求而渲染已变更）→ STOP，不擅自以任一方为准。
- 死规则核对中发现动态拼接无法静态排除（如服务端模板、字符串常量表）→ 该类保留并 STOP 该条，不批量猜删。

## Maintenance notes

- 合并后样式单层：新样式直接改 `styles.css` 对应选择器，不要再新建覆盖层文件；`.today-progress-card` 类选择器今后只应出现一次。
- reviewer 重点：随机抽 5 个同名选择器核对合并值 = 原 sport.css 值（`git show HEAD~1:src/sport.css | grep -A5 <sel>` 对比）。
- 后续可选：引入 stylelint unused-class 规则防死类复发（单独计划）。
