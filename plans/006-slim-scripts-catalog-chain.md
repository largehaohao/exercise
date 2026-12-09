# Plan 006: 精简 scripts/ 一次性目录导出链

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 3053475..HEAD -- scripts/ package.json README.md ios/README.md`
> If any in-scope file changed since this plan was written, compare the "Current state" excerpts against the live code before proceeding; on a mismatch, treat it as a STOP condition.

## Status

- **Priority**: P3
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: tech-debt
- **Planned at**: commit `3053475`, 2026-12-09

## Why this matters

`scripts/` 中一条「从浏览器 IndexedDB 导出目录 → 更新 seed-catalog.ts」的链路是一次性手工流程的残留：它依赖未声明的 `puppeteer`、写死的本机 Chrome profile 路径和一份 25K 的本地导出 JSON。日常维护只需 `sync-seed-catalog.mjs`（web→iOS 同步）等已文档化脚本。删除一次性链可减少误用面（新协作者照着 README 找不到入口、误跑旧脚本会覆盖 seed 数据）。

## Current state

- **在用、勿删**（均有真实入口）：
  - `scripts/prepare-sites-worker.mjs`（66 行）—— `package.json:8` build 末环，生成 `dist/server/index.js` Worker，必备。
  - `scripts/sync-seed-catalog.mjs`（31 行）—— README:110 与 ios/README:64 明示（web seed-catalog.ts → iOS SeedCatalog.json）。
  - `scripts/generate-xcodeproj.py`（592 行）—— README:111 / ios/README:33 明示（重生成 Xcode 工程）。
  - `scripts/generate-ios-icons.py`（66 行）—— README:112 / ios/README:93 明示（需 Pillow）。
- **待删一次性链**（无 npm script、无 README 提及；grep `package.json`、`README.md`、`ios/README.md`、`.github/**` 零命中）：
  - `scripts/export-catalog-from-idb.mjs`（153 行）—— 文件头自述需 `npm install --no-save puppeteer` + 本地 Chrome profile（`~/Library/Application Support/Google/Chrome/Default`）+ dev server 在跑，属个人环境一次性导出。
  - `scripts/compare-catalog.mjs`（91 行）—— 依赖命令行传入 `.store` 路径比对，无文档入口。
  - `scripts/update-seed-catalog.mjs`（69 行）—— 依赖 `scripts/.catalog-export.json` 回写 `src/db/seed-catalog.ts`，与上二配套。
  - `scripts/.catalog-export.json`（约 25K 本地导出快照，含 `"port": 5173` 个人环境数据）—— 生成物不应入库。
- 删除后 `src/db/seed-catalog.ts` 与 iOS `SeedCatalog.json` 本身不受影响（静态种子数据，`sync-seed-catalog.mjs` 仍可运行核对一致性）。

## Commands you will need

| Purpose | Command | Expected on success |
|---------|---------|---------------------|
| Ref check | `grep -rn "export-catalog-from-idb\\|compare-catalog\\|update-seed-catalog\\|catalog-export" package.json README.md ios/README.md .github src backend ios --include="*.ts" --include="*.tsx" --include="*.md" --include="*.yml" --include="*.swift" --include="*.go" 2>/dev/null` | 无匹配 |
| Typecheck | `npx tsc -b` | exit 0 |
| Tests | `npm test` | 与基线一致（001 后全绿） |

## Scope

**In scope** (the only files you should modify/delete):
- DELETE `scripts/export-catalog-from-idb.mjs`
- DELETE `scripts/compare-catalog.mjs`
- DELETE `scripts/update-seed-catalog.mjs`
- DELETE `scripts/.catalog-export.json`（`git rm`；删除后可把 `.catalog-export.json` 加入 `.gitignore`——与 plan 004 的 gitignore 追加合并执行亦可，二选一保留其一即可，勿冲突）

**Out of scope** (do NOT touch):
- 其余 4 个在用脚本（prepare/sync/generate-*）、`src/db/seed-catalog.ts`、`ios/.../SeedCatalog.json` 内容
- `package.json` scripts 段（待删三脚本从未注册，无需改）

## Git workflow

- Branch: `advisor/006-slim-scripts-catalog-chain`
- Commit: `chore(scripts): remove one-off IDB catalog export chain`
- Do NOT push or open a PR unless instructed.

## Steps

### Step 1: 复核零引用

Run 上表 Ref check 命令 → 无匹配才继续；若命中 README 等文档，STOP 并报告（说明该链已转正，需改判保留）。
**Verify**: grep 无输出。

### Step 2: 删除四文件

```bash
git rm -q scripts/export-catalog-from-idb.mjs scripts/compare-catalog.mjs scripts/update-seed-catalog.mjs scripts/.catalog-export.json
```
**Verify**: `git status --porcelain` 显示 4 个 D；`ls scripts/` 仅剩 4 个在用脚本。

### Step 3: 验证种子同步链仍可用

```bash
node scripts/sync-seed-catalog.mjs && git diff --stat -- ios/DailyTrainingManager/Resources/SeedCatalog.json
```
期望：无 diff（或仅换行级差异？script 直接写出，内容应一致）。有实质 diff → 说明当前种子已漂移，STOP 并报告（不在本计划内顺手同步）。
再跑：`npx tsc -b` exit 0、`npm test` 与基线一致（001 后全绿）、`npm run build` exit 0（验证 prepare-sites-worker 未受牵连）。
**Verify**: 三命令 exit 0；SeedCatalog.json 无实质 diff。

## Test plan

- 无新测试（脚本无测试覆盖，删除以零引用 + 构建绿为准）。

## Done criteria

- [ ] 四文件已从 `git ls-files scripts/` 消失
- [ ] `npm run build` exit 0（prepare-sites-worker 仍工作）
- [ ] `sync-seed-catalog.mjs` 运行后 SeedCatalog.json 无实质 diff
- [ ] `git diff --stat` 文件 ⊆ Scope

## STOP conditions

- Ref check 命中真实文档/CI 引用 → STOP。
- Step 3 出现 SeedCatalog.json 实质 diff → STOP（种子漂移，另开计划处理，勿在本计划内覆盖）。

## Maintenance notes

- 若将来需从真实浏览器数据更新种子目录，应以保留脚本为范本写带 npm script 的正式入口，并声明 puppeteer 依赖，勿再走 `--no-save` 临时链。
- README:131「scripts/ # 种子同步、工程与图标生成、部署打包」删后仍准确，无需改动。
