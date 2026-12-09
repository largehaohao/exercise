# Plan 004: 清理 iOS 用户态文件入库并补 gitignore

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 3053475..HEAD -- .gitignore ios/DailyTrainingManager.xcodeproj`
> If any in-scope file changed since this plan was written, compare the "Current state" excerpts against the live code before proceeding; on a mismatch, treat it as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: dx
- **Planned at**: commit `3053475`, 2026-12-09

## Why this matters

Xcode 个人界面状态 `UserInterfaceState.xcuserstate`（16.9K 二进制）被 git 跟踪，每次开工程都产生无意义 diff、易冲突，且泄露本机路径/窗口状态。`.DS_Store` 同理。把它们移出仓库并写入 .gitignore，可消除一类周期性噪音，不影響工程构建（xcuserstate 是纯个人 UI 状态，shared scheme 在 `xcshareddata/` 未动）。

## Current state

- `git ls-files ios/ | grep xcuser` → 命中 `ios/DailyTrainingManager.xcodeproj/project.xcworkspace/xcuserdata/zhanghao.xcuserdatad/UserInterfaceState.xcuserstate`。
- `ios/.DS_Store` 存在于工作区（`git status --ignored` 显示 `!! ios/.DS_Store`，根 `.gitignore:5` 已有 `.DS_Store`——但已跟踪文件不受 ignore 影响，须先 `git rm --cached`）。
- 根 `.gitignore`（9 行）现状：
  ```
  .superpowers/
  node_modules
  dist
  *.local
  .DS_Store
  .vercel
  .env*
  !backend/.env.example
  backend/.secrets/
  ```
  缺：`xcuserdata/`、`.hallmark/`、`.codegraph/`（db 已由 `.codegraph/.gitignore` 自行 ignore，但配置若按 002 删除后需在此拦截）、`*.xcuserstate`、`test-results/`、`*.patch`、`premium-*.json`（配合 002）、`.workbuddy-ai/`。
- 构建不受影响依据：`.github/workflows/ios.yml` 用 `xcodebuild -project ... -scheme DailyTrainingManager build test`，从不读取 xcuserstate；`ios/project.yml` 亦不引用它；`scripts/generate-xcodeproj.py` 生成的 pbxproj 不依赖用户态。

## Commands you will need

| Purpose | Command | Expected on success |
|---------|---------|---------------------|
| Index check | `git ls-files ios/ \| grep xcuserstate` | 无匹配 |
| Ignore check | `git check-ignore -v ios/DailyTrainingManager.xcodeproj/project.xcworkspace/xcuserdata/zhanghao.xcuserdatad/UserInterfaceState.xcuserstate` | 命中 .gitignore 规则 |
| Build (optional, macOS) | `xcodebuild -project ios/DailyTrainingManager.xcodeproj -scheme DailyTrainingManager -destination 'generic/platform=iOS Simulator' build` | exit 0（无模拟器环境可跳过并注明） |

## Scope

**In scope** (the only files you should modify):
- `.gitignore`（追加规则）
- `git rm --cached ios/.../UserInterfaceState.xcuserstate`（从索引移除，保留本地文件）
- `git rm --cached ios/.DS_Store`（若已跟踪；当前为 ignored 未跟踪则跳过此步，见 Step 1 核对）

**Out of scope** (do NOT touch):
- `ios/DailyTrainingManager.xcodeproj/project.pbxproj`、`xcshareddata/xcschemes/**`（共享 scheme 是 CI 必需，勿删）
- `ios/project.yml`、`scripts/generate-xcodeproj.py`
- 任何 Swift 源码

## Git workflow

- Branch: `advisor/004-ios-userdata-gitignore`
- Commit: `chore(ios): stop tracking xcuserdata and ignore local tool artifacts`
- Do NOT push or open a PR unless instructed.

## Steps

### Step 1: 核对跟踪状态并移出索引

```bash
git ls-files ios/ | grep -E "xcuserstate|DS_Store"
git rm --cached ios/DailyTrainingManager.xcodeproj/project.xcworkspace/xcuserdata/zhanghao.xcuserdatad/UserInterfaceState.xcuserstate
```
若 `.DS_Store` 无 ls-files 命中（仅 ignored），跳过该文件。
**Verify**: `git status --porcelain` 显示该文件 D（staged）；本地文件仍在（`ls <path>` 存在）。

### Step 2: 补 .gitignore

根 `.gitignore` 末尾追加（保留现有行序，在 `backend/.secrets/` 后追加）：
```
# Xcode per-user state
xcuserdata/
*.xcuserstate
# Local tool artifacts
.hallmark/
.codegraph/
.workbuddy-ai/
test-results/
*.patch
premium-*.json
```
**Verify**: `git check-ignore -v ios/DailyTrainingManager.xcodeproj/project.xcworkspace/xcuserdata/zhanghao.xcuserdatad/UserInterfaceState.xcuserstate` 输出命中 `.gitignore` 第 X 行；`git check-ignore .hallmark/log.json`（002 已删时路径不存在亦可，规则命中即可）。

### Step 3: 回归

Run: `git status --porcelain` → 仅 `.gitignore` 修改 + xcuserstate 删除暂存；有 Xcode 环境时跑上方 xcodebuild build 命令。
**Verify**: 无 Scope 外文件；构建 exit 0 或已注明环境跳过原因。

## Test plan

- 无新测试。验收 = ls-files 无 xcuserstate + check-ignore 命中 + 可选 xcodebuild 成功。

## Done criteria

- [ ] `git ls-files | grep xcuserstate` 无匹配
- [ ] `git check-ignore -v <xcuserstate path>` 命中新规则
- [ ] `.gitignore` 差异仅为追加块
- [ ] `xcshareddata/xcschemes/DailyTrainingManager.xcscheme` 仍被跟踪（`git ls-files ios/` 含之）

## STOP conditions

- `xcshareddata/` 下也被规则误伤（`git check-ignore` 命中 scheme 路径）→ STOP，改用更窄规则 `project.xcworkspace/xcuserdata/` 后重试。
- `git rm --cached` 后本地文件被删 → 用 `git checkout -- <path>` 恢复并改用 `--cached` 重做；仍不行 STOP。

## Maintenance notes

- 与 plan 002 协同：002 删除 `.hallmark/.codegraph` 跟踪文件后，本规则防止 X 再入库。若 002 未执行，本计划的 ignore 规则对已跟踪文件无效（gitignore 不影响已跟踪），须 002 先删文件。
- 新协作者首次开工程 Xcode 会重建个人 xcuserdata，ignore 后不再产生 diff。
