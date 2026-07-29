# Daily Training Manager — Design Spec

**Date:** 2026-07-29  
**Status:** Approved for implementation planning  
**Stack:** Vite + React + TypeScript + IndexedDB (Dexie)

## Goal

A desktop-first local web app to manage daily training: pick exercises from a personal library, complete/delete them, reuse templates or prior days, and review history with basic completion stats. No backend, no accounts.

## Decisions (locked)

| Topic | Choice |
|-------|--------|
| Scope | Full training log: daily checklist + history + completion rates |
| Persistence | Browser only (IndexedDB) |
| Device | Desktop-first |
| Daily list building | Copy/template **and** add from library |
| Exercise library | Fully editable (categories + exercises) |
| Today layout | **A** — checklist-focused; add / copy-template via modals |
| Out of scope | Sync, mobile-first UI, export/import backup, reminders, social |

## Architecture

Single-page app with left nav and three views:

1. **今日训练** (default) — date-scoped session checklist
2. **动作库** — browse/edit categories and exercises
3. **历史统计** — past sessions + simple aggregates

```
UI (React views)
  → repositories (typed CRUD)
    → Dexie / IndexedDB
```

No network calls. Seed the exercise library on first launch from the built-in catalog (user-provided list).

## Data model

### Category

- `id`, `name`, `emoji` (optional), `sortOrder`
- First-level body areas: 脚踝, 臀腿, 核心, 背部, 肩膀, 手臂, 胸部, 有氧
- User-editable; can create/rename/delete/reorder

### Exercise

- `id`, `categoryId`, `name`, `groupLabel` (secondary group string, e.g. 放松 / 拉伸), `note` (optional), `sortOrder`
- Nested variants in the seed list (e.g. 单腿站立平衡 → 晃动/负重/闭眼) are stored as **separate exercises** with names that include the parent context (e.g. `单腿站立平衡 · 晃动`), under the same `groupLabel`
- Fully CRUD in the library UI

### Session

- `id`, `date` (YYYY-MM-DD, unique), `createdAt`, `updatedAt`
- One session per calendar day

### SessionItem

- `id`, `sessionId`, `exerciseId` (nullable if exercise later deleted)
- **Snapshots:** `name`, `categoryName`, `groupLabel` — so history stays stable if the library changes
- `completed` (boolean), `note` (optional free text for sets/reps/comments), `sortOrder`
- Default: **no duplicate** of the same `exerciseId` within one session

### Template

- `id`, `name`, `createdAt`
- Items: list of `{ exerciseId, nameSnapshot }`; applying a template resolves live library entries when possible, skips missing exercises with a short notice, and writes SessionItems for the target date

### Derived stats

- Per session: `completedCount / totalCount`
- History aggregates: last 7 / 30 days average completion rate, training days count, total completed items

## UI / flows

### Shell

- Left sidebar: app title + 今日 / 动作库 / 历史
- Main content fills remaining width (desktop)

### 今日训练 (Layout A)

**Header**

- Date control (default today; can open another day)
- Progress text: `已完成 n / m`
- Actions: `从库添加`, `复制/模板`

**List**

- Grouped by first-level category name (from snapshot)
- Each row: complete checkbox, name, optional note, delete
- Drag-and-drop reorder within the day

**Modal: 从库添加**

1. Pick first-level category
2. See exercises by `groupLabel`; multi-select
3. Confirm → append to today’s session
4. Exercises already on today are disabled / marked; duplicates not allowed by default

**Modal: 复制/模板**

- Copy from a past date
- Apply a saved template
- Save current day as a new template
- If target day already has items: choose **覆盖** or **追加** (confirm before 覆盖)

### 动作库

- Category list (add / rename / delete / reorder)
- For selected category: exercises grouped by `groupLabel`
- Exercise CRUD: name, group label, note, delete
- Creating a new `groupLabel` is free text (no separate Group table)
- Deleting a category that still has exercises requires confirmation (and either block or cascade — **cascade delete exercises** after confirm)

### 历史统计

- Summary cards: avg completion rate (7d / 30d), training days, total completed items
- Session list newest-first: date, `n/m`, completion rate (progress bar)
- Click a row → navigate to 今日 view with that date selected (**editable**)

## Empty & error states

- IndexedDB unavailable or read/write failure: persistent top banner; mutating actions disabled
- Empty today: CTA to 从库添加 or 复制/模板
- Empty category: CTA to add exercise
- Confirm before: delete category with children, delete exercise, overwrite today’s list

## Seed data

On first DB init, insert categories and exercises from the user-provided catalog:

- 脚踝 (放松 / 拉伸 / 肌力训练 / 足部活动度 / 脚趾)
- 臀腿 (放松 / 拉伸 / 臀肌 / 单腿稳定 / 内收肌 / 盆底肌 / 腘绳肌 / 股四头肌 / 屈髋肌群)
- 核心 (放松 / 拉伸 / 核心稳定 / 核心力量 / 后链 / 补充)
- 背部 (放松 / 激活 / 训练)
- 肩膀 (放松 / 活动度 / 稳定 / 力量 / 颈肩)
- 手臂 (肱二头肌 / 前臂/动态 / 肱三头肌)
- 胸部 (放松 / 活动度 / 训练)
- 有氧 (日常 / 体育中心)

Aerobic items that include duration in the name (e.g. `原地高抬腿：10 min`) keep that text as the exercise `name`.

## Acceptance criteria

1. First launch shows the full seed library by category and group
2. User can add exercises to today by first-level category; complete, delete, and note items
3. Copy day / save & apply template work; overwrite and append both work
4. Library supports full CRUD for categories and exercises
5. History lists past days and shows 7/30-day completion stats
6. Refreshing the page keeps all data in the same browser

## Non-goals (v1)

- Account / cloud sync
- Mobile-optimized layout
- Export/import JSON backup
- Reminders, timers, or set/rep structured fields beyond free-text notes
- Calendar heatmap as primary navigation
