# Plan 002: 删除根目录孤儿文件与工具残留

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 3053475..HEAD -- pelican-bicycle.html premium-audit.json premium-ui.json README.md UX-CONTRACT.md DESIGN.md .hallmark .codegraph .openai`
> If any in-scope file changed since this plan was written, compare the "Current state" excerpts against the live code before proceeding; on a mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: tech-debt
- **Planned at**: commit `3053475`, 2026-12-09

## Why this matters

根目录混入了与训练应用无关的演示页、一次性审计输出和多个工具的本地状态文件。它们被 git 跟踪后增加噪音、误导协作者（以为 pelican 是应用一部分），且 `daily-training-workbench.html` 已从工作区删除却仍在 README 中列为原型，文档与现实脱节。本计划只删已被 advisor 逐个验证零引用的文件，并同步修正文档提及。

## Current state

逐项已验证零引用（grep 范围：`src/**`、`index.html`、`vite.config.ts`、`package.json`、`.github/**`，排除 node_modules/dist/.git）：

- `pelican-bicycle.html`（16K）—— Three.js「Pelican on a Bicycle」独立演示页，c36f124 误入库；src/index 中零引用。
- `premium-audit.json`（230B，`findings: []` 空结果）—— 仅 `UX-CONTRACT.md:155` 一行文字提及；无脚本读取它。
- `premium-ui.json`（584B）—— 审计能力清单，同上零代码引用。
- `.hallmark/log.json` + `.hallmark/preflight.json` —— Hallmark 工具的历史记录，build/test 不读取。
- `.codegraph/config.json` + `.codegraph/.gitignore` + `.cursor/rules/codegraph.mdc` —— CodeGraph 工具配置；`codegraph.db*` 已 ignore，仅配置入库。
- `.openai/hosting.json`（`{"project_id": "appgprj_..."}`）—— 平台托管元数据，仓库内无代码读取；**注意**：删除前确认当前部署是否仍依赖该 project_id 查部署状态（见 STOP）。
- `daily-training-workbench.html` —— 已删（`git status` 显示 ` D`），但 `README.md:127` 仍写「工作台格式的可运行原型」。本计划不恢复它，改为删除该行文档描述（原型已在 ee5c428 传播进正式应用，无独立存在价值；如需留档应从 git 历史取回，勿阻塞本次清理）。

**勿删**（advisor 已验证在用，见 plans/README「considered and rejected」）：`tokens.css`（`src/styles.css:3` import）、`DESIGN.md`/`UX-CONTRACT.md` 本体（仅摘除 premium-audit 提及句时保留文档）、`docs/superpowers/**`。

未跟踪残留（不进 git，仅本地清理，可顺手在 Step 5 做）：`ui-ux-10-rounds.patch`（27K，已合入 HEAD 3053475 的同名提交需核对）、`.workbuddy-ai/`（memory 笔记）、`test-results/`（空目录）。

## Commands you will need

| Purpose | Command | Expected on success |
|---------|---------|---------------------|
| Typecheck | `npx tsc -b` | exit 0 |
| Tests | `npm test` | 与删除前失败集合一致（基线见 plans/001；若 001 未做，23 failed 不得新增） |
| Ref check | `grep -rn "pelican-bicycle\|premium-audit\|premium-ui" src index.html vite.config.ts package.json README.md` | 无匹配 |

## Scope

**In scope** (the only files you should modify/delete):
- DELETE `pelican-bicycle.html`
- DELETE `premium-audit.json`, `premium-ui.json`
- DELETE `.hallmark/log.json`, `.hallmark/preflight.json`（删后目录消失）
- DELETE `.codegraph/config.json`, `.codegraph/.gitignore`, `.cursor/rules/codegraph.mdc`
- DELETE `.openai/hosting.json`（过 STOP 确认后）
- EDIT `README.md` 第 127 行附近：删除 `daily-training-workbench.html` 原型行
- EDIT `UX-CONTRACT.md:155`：删除指向 `premium-audit.json` 的半句（保留原句其余部分通顺）

**Out of scope** (do NOT touch):
- `tokens.css`, `DESIGN.md`, `UX-CONTRACT.md` 其余内容，`docs/**`
- `.workbuddy-ai/`、`ui-ux-10-rounds.patch`、`test-results/` 的 git 状态（未跟踪文件不进提交；本地删除仅作 Step 5 可选清理，不要 `git add` 它们）
- 任何 `src/**` 产品代码

## Git workflow

- Branch: `advisor/002-delete-orphan-root-files`
- Commit: `chore: remove orphan demo/audit/tool artifacts from repo root`（一 commit 删一组，或按文件组分 commit 均可）
- Do NOT push or open a PR unless instructed.

## Steps

### Step 1: 删跟踪的孤儿文件

```bash
git rm -q pelican-bicycle.html premium-audit.json premium-ui.json .hallmark/log.json .hallmark/preflight.json .codegraph/config.json .codegraph/.gitignore .cursor/rules/codegraph.mdc
```
**Verify**: `git status --porcelain` 显示上述 D；`ls pelican-bicycle.html` → No such file。

### Step 2: 修文档悬空引用

- `README.md` 删除第 127 行原型行（及相邻目录树行若连带断裂，一并对齐）。
- `UX-CONTRACT.md:155` 删 `Recorded in ... premium-audit.json` 半句。
**Verify**: `grep -rn "daily-training-workbench.html\|premium-audit" README.md UX-CONTRACT.md DESIGN.md` → 无匹配（`src/sport.css:211` 的历史注释与 `.hallmark` 已删引用不在此列，保留注释不动）。

### Step 3: .openai/hosting.json 确认后删除

先确认：当前生产部署是否走 `.openai/hosting.json` 的 project_id（查 README 部署段落/vercel.json——vercel.json 无此引用）。确认无依赖后 `git rm .openai/hosting.json`；若部署依赖，STOP 并在本计划外保留该文件、仅在 plans/README 标注 REJECTED 原因。
**Verify**: `grep -rn "hosting.json\\|appgprj" . --include="*.md" --include="*.json" 2>/dev/null | grep -v node_modules | grep -v plans/` → 无匹配。

### Step 4: 回归

Run: `npx tsc -b` → exit 0；`npm test` → 失败集合与删前一致（执行过 001 时应为全绿）。
**Verify**: 无新增失败；`git diff --cached --stat` 文件清单 ⊆ Scope。

### Step 5: （可选，本地不入 git）清理未跟踪残留

确认 `ui-ux-10-rounds.patch` 内容已在 HEAD（`git log --oneline -1` = 3053475 style(web) 同主题）后，本地删除 `ui-ux-10-rounds.patch` 与空目录 `test-results/`；`.workbuddy-ai/` 含用户笔记 memory，默认保留，仅在用户确认后删。
**Verify**: `git status --porcelain` 中 `?? ui-ux-10-rounds.patch` 与 `?? .workbuddy-ai/` 按上述处理后消失/保留符合预期。

## Test plan

- 无新测试；验收 = tsc 0 + 测试失败集合不变。若 001 已合入，全量 `npm test` 应全绿。

## Done criteria

- [ ] 上列 tracked 文件已 `git rm`（`git ls-files | grep -E "pelican|premium-|hallmark|codegraph|hosting"` 无匹配）
- [ ] `npx tsc -b` exit 0，`npm test` 无新增失败
- [ ] README/UX-CONTRACT 无悬空提及
- [ ] `git status` 无 Scope 外改动

## STOP conditions

- `.openai/hosting.json` 被证实为现行部署依赖 → STOP，保留该文件并报告。
- `ui-ux-10-rounds.patch` 与 HEAD 内容不一致（有未合入改动）→ Step 5 对该文件 STOP，不得删。
- 任一待删文件在当前 HEAD 新增了真实引用（drift check 有输出且 grep 命中 src/package.json）→ STOP。

## Maintenance notes

- `.gitignore` 后续可补：`.hallmark/`、`.codegraph/`（保留本地 db ignore）、`premium-*.json`、`*.patch`、`test-results/`、`.workbuddy-ai/`，防止工具残留再次入库（可与 004 合并提交）。
- reviewer 重点看：README 目录树删行后是否仍通顺、UX-CONTRACT 删句后句子完整。
