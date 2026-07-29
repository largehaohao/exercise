# Daily Training Manager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a desktop-first local Vite + React + TypeScript app that manages daily training checklists, an editable exercise library (seeded on first launch), templates/copy-day flows, and history completion stats — all persisted in IndexedDB via Dexie.

**Architecture:** SPA with left sidebar and three views (今日训练 / 动作库 / 历史统计). UI talks only to typed repository functions; repositories talk only to a Dexie database. No network. Seed catalog inserts on first empty DB open. Session items snapshot exercise/category names so history stays stable when the library changes.

**Tech Stack:** Vite 6, React 19, TypeScript 5.7+, Dexie 4, Vitest 3, fake-indexeddb, @testing-library/react, @dnd-kit/core + @dnd-kit/sortable, date-fns (optional — prefer tiny local date helpers to stay YAGNI).

## Global Constraints

- Persistence: browser IndexedDB only via Dexie; no backend, no accounts, no sync
- Device: desktop-first layout (sidebar + main); not mobile-optimized
- UI language: Chinese labels as specified (今日训练, 动作库, 历史统计, 从库添加, 复制/模板, 已完成 n / m, 覆盖, 追加, etc.)
- Today layout: Layout A — checklist-focused; add / copy-template via modals
- No duplicates of the same `exerciseId` within one session (default)
- SessionItem stores name/categoryName/groupLabel snapshots; `exerciseId` may become null if exercise deleted later (keep snapshot rows)
- Nested seed variants become separate exercises named `父动作 · 变体` (e.g. `单腿站立平衡 · 晃动`)
- Out of scope (do not build): sync, mobile-first UI, export/import backup, reminders, timers, structured set/rep fields, calendar heatmap nav
- Testing: Vitest + fake-indexeddb for DB/repos; RTL for view logic where noted
- Commits: small, frequent, conventional (`feat:`, `test:`, `chore:`)

---

## File Structure

```
package.json
vite.config.ts
tsconfig.json
tsconfig.app.json
tsconfig.node.json
index.html
.gitignore                    # extend for node_modules, dist, etc.
src/vite-env.d.ts
src/main.tsx                  # React root + ensureDbReady()
src/App.tsx                   # view state + shell wiring
src/styles.css                # desktop shell + views (no separate CSS framework)
src/db/types.ts               # Category, Exercise, Session, SessionItem, Template, TemplateItem
src/db/database.ts            # Dexie subclass + table defs + ensureDbReady()
src/db/seed-catalog.ts        # FULL built-in catalog (categories + exercises)
src/db/seed.ts                # seedIfEmpty(db)
src/db/categoriesRepo.ts
src/db/exercisesRepo.ts
src/db/sessionsRepo.ts
src/db/templatesRepo.ts
src/db/stats.ts
src/lib/dates.ts              # todayYmd(), format helpers
src/lib/dbStatus.ts           # { ok, error } signal for banner
src/components/AppShell.tsx
src/components/ErrorBanner.tsx
src/components/ConfirmDialog.tsx
src/views/TodayView.tsx
src/views/LibraryView.tsx
src/views/HistoryView.tsx
src/components/today/SessionItemRow.tsx
src/components/today/AddFromLibraryModal.tsx
src/components/today/CopyTemplateModal.tsx
src/components/today/SortableSessionList.tsx
src/components/library/CategoryPanel.tsx
src/components/library/ExercisePanel.tsx
src/components/history/StatsCards.tsx
src/components/history/SessionHistoryList.tsx
src/db/*.test.ts              # colocated or src/db/__tests__/
src/lib/dates.test.ts
src/db/stats.test.ts
```

Responsibility rule: one repo file per aggregate; views own orchestration; components stay presentational + local UI state.

---

### Task 1: Scaffold Vite + React + TypeScript + Vitest

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/vite-env.d.ts`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: nothing
- Produces: runnable Vite app; `npm test` runs Vitest; deps `dexie`, `fake-indexeddb`, `@testing-library/react`, `@testing-library/jest-dom`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`

- [ ] **Step 1: Scaffold the project**

```bash
cd /Users/zhanghao/.claude/skills/test/exercise
npm create vite@latest . -- --template react-ts
```

If the directory is non-empty, create in a temp folder and move files, or manually write the Vite React-TS files matching Vite 6 defaults. Keep existing `docs/` and `.gitignore` content; merge ignore rules.

- [ ] **Step 2: Install runtime and test dependencies**

```bash
npm install dexie @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
npm install -D vitest @vitest/coverage-v8 jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event fake-indexeddb
```

- [ ] **Step 3: Configure Vitest in `vite.config.ts`**

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
  },
})
```

Create `src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
```

Add to `package.json` scripts:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

Extend `.gitignore`:

```
node_modules
dist
*.local
.DS_Store
```

- [ ] **Step 4: Smoke-test App**

Replace `src/App.tsx` temporarily with:

```tsx
export default function App() {
  return <h1>每日训练</h1>
}
```

Run:

```bash
npm test -- --passWithNoTests
npm run build
```

Expected: Vitest exits 0 (no tests or pass); `tsc` + Vite build succeed.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json index.html src .gitignore
git commit -m "$(cat <<'EOF'
chore: scaffold Vite React TypeScript app with Vitest

EOF
)"
```

---

### Task 2: Domain types + Dexie database

**Files:**
- Create: `src/db/types.ts`, `src/db/database.ts`, `src/db/database.test.ts`
- Test: `src/db/database.test.ts`

**Interfaces:**
- Consumes: Dexie from Task 1
- Produces:
  - Types: `Category`, `Exercise`, `Session`, `SessionItem`, `Template`, `TemplateItem`
  - `export class TrainingDB extends Dexie` with tables `categories`, `exercises`, `sessions`, `sessionItems`, `templates`
  - `export function createDb(name?: string): TrainingDB`
  - `export async function ensureDbReady(db: TrainingDB): Promise<void>` (opens DB; seeding comes in Task 3)

- [ ] **Step 1: Write the failing test**

```ts
// src/db/database.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDb } from './database'

describe('TrainingDB', () => {
  beforeEach(async () => {
    const db = createDb('test-training-db')
    await db.delete()
    await db.open()
    db.close()
  })

  it('opens with expected tables', async () => {
    const db = createDb('test-training-db')
    await db.open()
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      ['categories', 'exercises', 'sessionItems', 'sessions', 'templates'].sort(),
    )
    db.close()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/db/database.test.ts
```

Expected: FAIL — cannot find module `./database` or `createDb` not exported.

- [ ] **Step 3: Write types + Dexie class**

```ts
// src/db/types.ts
export type Category = {
  id?: number
  name: string
  emoji?: string
  sortOrder: number
}

export type Exercise = {
  id?: number
  categoryId: number
  name: string
  groupLabel: string
  note?: string
  sortOrder: number
}

export type Session = {
  id?: number
  date: string // YYYY-MM-DD, unique
  createdAt: number
  updatedAt: number
}

export type SessionItem = {
  id?: number
  sessionId: number
  exerciseId: number | null
  name: string
  categoryName: string
  groupLabel: string
  completed: boolean
  note?: string
  sortOrder: number
}

export type TemplateItem = {
  exerciseId: number
  nameSnapshot: string
}

export type Template = {
  id?: number
  name: string
  createdAt: number
  items: TemplateItem[]
}
```

```ts
// src/db/database.ts
import Dexie, { type EntityTable } from 'dexie'
import type {
  Category,
  Exercise,
  Session,
  SessionItem,
  Template,
} from './types'

export class TrainingDB extends Dexie {
  categories!: EntityTable<Category, 'id'>
  exercises!: EntityTable<Exercise, 'id'>
  sessions!: EntityTable<Session, 'id'>
  sessionItems!: EntityTable<SessionItem, 'id'>
  templates!: EntityTable<Template, 'id'>

  constructor(name = 'daily-training') {
    super(name)
    this.version(1).stores({
      categories: '++id, sortOrder, name',
      exercises: '++id, categoryId, groupLabel, sortOrder, name',
      sessions: '++id, &date, updatedAt',
      sessionItems: '++id, sessionId, exerciseId, sortOrder',
      templates: '++id, name, createdAt',
    })
  }
}

export function createDb(name?: string): TrainingDB {
  return new TrainingDB(name)
}

let singleton: TrainingDB | null = null

export function getDb(): TrainingDB {
  if (!singleton) singleton = createDb()
  return singleton
}

export async function ensureDbReady(db: TrainingDB = getDb()): Promise<void> {
  await db.open()
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npm test -- src/db/database.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/db/types.ts src/db/database.ts src/db/database.test.ts
git commit -m "$(cat <<'EOF'
feat: add Dexie schema and domain types

EOF
)"
```

---

### Task 3: Seed catalog + first-launch seed

**Files:**
- Create: `src/db/seed-catalog.ts`, `src/db/seed.ts`, `src/db/seed.test.ts`
- Modify: `src/db/database.ts` (`ensureDbReady` calls `seedIfEmpty`)

**Interfaces:**
- Consumes: `TrainingDB`, types from Task 2
- Produces:
  - `export type SeedCategory = { name: string; emoji: string; groups: Record<string, string[]> }`
  - `export const SEED_CATALOG: SeedCategory[]` — **full user catalog**
  - `export async function seedIfEmpty(db: TrainingDB): Promise<{ seeded: boolean }>`
  - Variant rule: if a bullet has children, emit only `父 · 子` rows (no bare parent)

**Full seed content** (implement exactly in `seed-catalog.ts`):

| Category | emoji | groupLabel → exercises |
|----------|-------|------------------------|
| 脚踝 | 🦶 | 放松: 筋膜球滚脚底、跟腱; 花生球滚压外踝、足跟内侧; 小腿泡沫轴滚压; 胫骨后肌松解 |
| | | 拉伸: 足跟拉伸; 足背拉伸 |
| | | 肌力训练: 提踵; Short Foot; 单腿站立平衡 · 晃动; 单腿站立平衡 · 负重; 单腿站立平衡 · 闭眼; 外翻训练（手阻力对抗外翻）; 弹力带足背屈训练 |
| | | 足部活动度: 前脚掌踩球旋转（单侧）; 前脚掌内侧踩压泡沫轴边缘 |
| | | 脚趾: 手指交叉前后扭动脚部; 各方向拉伸脚趾; 背屈; 跖屈 |
| 臀腿 | 🍑 | 放松: 泡沫轴滚压臀腿; 筋膜球滚压臀腿 |
| | | 拉伸: 大腿前侧拉伸; 大腿后侧拉伸 |
| | | 臀肌: 臀桥 / 臀推; 蚌式开合; 螃蟹步; 侧抬腿 |
| | | 单腿稳定: 单腿硬拉; 保加利亚分腿蹲 |
| | | 内收肌: 滑片劈叉 |
| | | 盆底肌: Gdong |
| | | 腘绳肌: 直腿硬拉; 后抬腿; 北欧挺 |
| | | 股四头肌: 反向北欧挺; 单腿倒蹬机 |
| | | 屈髋肌群: 前抬腿 |
| 核心 | 🧱 | 放松: 腰方肌滚压 |
| | | 拉伸: 腹肌拉伸 |
| | | 核心稳定: 死虫; 对抗式死虫; 仰卧杠铃片对抗; 平板支撑; 侧平板支撑 |
| | | 核心力量: V 字卷腹; 举腿; 俄罗斯转体; 绳索推（抗旋转） |
| | | 后链: 山羊挺; 侧向挺; 单侧农夫行走 |
| | | 补充: 俯卧哑铃划船 |
| 背部 | 🪽 | 放松: 滚压 |
| | | 激活: 弹力带绕肩 |
| | | 训练: 高位下拉 / 引体向上; 宽距划船; 直臂下压; 绳索面拉 |
| 肩膀 | 💪 | 放松: 斜方肌滚压; 枕后肌滚压 |
| | | 活动度: 弹力带绕肩; 棍辅助肩内外旋拉伸 |
| | | 稳定: 平躺握哑铃回位肱骨; 哑铃肩外旋; 绳索肩外旋 |
| | | 力量: 侧平举; 肩推 |
| | | 颈肩: 枕后肌群对抗训练 |
| 手臂 | 💪 | 肱二头肌: 二头弯举; 锤式弯举 |
| | | 前臂/动态: 哑铃摆动 |
| | | 肱三头肌: 绳索三头下拉; 身后三头撑起 |
| 胸部 | 🫀 | 放松: 胸小肌滚压 |
| | | 活动度: 俯身翻书; 弹力带绕肩 |
| | | 训练: 器械 / 杠铃推胸; 哑铃上斜推; 绳索夹下胸 |
| 有氧 | 🏃 | 日常: 原地高抬腿：10 min; 打拳：10 min |
| | | 体育中心: 投篮; 战绳 |

- [ ] **Step 1: Write the failing test**

```ts
// src/db/seed.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDb } from './database'
import { seedIfEmpty } from './seed'
import { SEED_CATALOG } from './seed-catalog'

describe('seedIfEmpty', () => {
  const dbName = 'test-seed-db'

  beforeEach(async () => {
    const db = createDb(dbName)
    await db.delete()
  })

  it('inserts all seed categories and exercises once', async () => {
    const db = createDb(dbName)
    await db.open()
    const first = await seedIfEmpty(db)
    expect(first.seeded).toBe(true)

    const categories = await db.categories.orderBy('sortOrder').toArray()
    expect(categories.map((c) => c.name)).toEqual([
      '脚踝', '臀腿', '核心', '背部', '肩膀', '手臂', '胸部', '有氧',
    ])

    const expectedExerciseCount = SEED_CATALOG.reduce(
      (n, cat) => n + Object.values(cat.groups).reduce((m, arr) => m + arr.length, 0),
      0,
    )
    expect(await db.exercises.count()).toBe(expectedExerciseCount)

    // nested variants expanded
    const names = (await db.exercises.toArray()).map((e) => e.name)
    expect(names).toContain('单腿站立平衡 · 晃动')
    expect(names).toContain('单腿站立平衡 · 负重')
    expect(names).toContain('单腿站立平衡 · 闭眼')
    expect(names).not.toContain('单腿站立平衡')

    // aerobic duration kept in name
    expect(names).toContain('原地高抬腿：10 min')

    const second = await seedIfEmpty(db)
    expect(second.seeded).toBe(false)
    expect(await db.exercises.count()).toBe(expectedExerciseCount)
    db.close()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/db/seed.test.ts
```

Expected: FAIL — missing `seed` / `seed-catalog` modules.

- [ ] **Step 3: Implement `seed-catalog.ts` with full data**

```ts
// src/db/seed-catalog.ts
export type SeedCategory = {
  name: string
  emoji: string
  groups: Record<string, string[]>
}

export const SEED_CATALOG: SeedCategory[] = [
  {
    name: '脚踝',
    emoji: '🦶',
    groups: {
      放松: [
        '筋膜球滚脚底、跟腱',
        '花生球滚压外踝、足跟内侧',
        '小腿泡沫轴滚压',
        '胫骨后肌松解',
      ],
      拉伸: ['足跟拉伸', '足背拉伸'],
      肌力训练: [
        '提踵',
        'Short Foot',
        '单腿站立平衡 · 晃动',
        '单腿站立平衡 · 负重',
        '单腿站立平衡 · 闭眼',
        '外翻训练（手阻力对抗外翻）',
        '弹力带足背屈训练',
      ],
      足部活动度: [
        '前脚掌踩球旋转（单侧）',
        '前脚掌内侧踩压泡沫轴边缘',
      ],
      脚趾: [
        '手指交叉前后扭动脚部',
        '各方向拉伸脚趾',
        '背屈',
        '跖屈',
      ],
    },
  },
  {
    name: '臀腿',
    emoji: '🍑',
    groups: {
      放松: ['泡沫轴滚压臀腿', '筋膜球滚压臀腿'],
      拉伸: ['大腿前侧拉伸', '大腿后侧拉伸'],
      臀肌: ['臀桥 / 臀推', '蚌式开合', '螃蟹步', '侧抬腿'],
      单腿稳定: ['单腿硬拉', '保加利亚分腿蹲'],
      内收肌: ['滑片劈叉'],
      盆底肌: ['Gdong'],
      腘绳肌: ['直腿硬拉', '后抬腿', '北欧挺'],
      股四头肌: ['反向北欧挺', '单腿倒蹬机'],
      屈髋肌群: ['前抬腿'],
    },
  },
  {
    name: '核心',
    emoji: '🧱',
    groups: {
      放松: ['腰方肌滚压'],
      拉伸: ['腹肌拉伸'],
      核心稳定: [
        '死虫',
        '对抗式死虫',
        '仰卧杠铃片对抗',
        '平板支撑',
        '侧平板支撑',
      ],
      核心力量: ['V 字卷腹', '举腿', '俄罗斯转体', '绳索推（抗旋转）'],
      后链: ['山羊挺', '侧向挺', '单侧农夫行走'],
      补充: ['俯卧哑铃划船'],
    },
  },
  {
    name: '背部',
    emoji: '🪽',
    groups: {
      放松: ['滚压'],
      激活: ['弹力带绕肩'],
      训练: ['高位下拉 / 引体向上', '宽距划船', '直臂下压', '绳索面拉'],
    },
  },
  {
    name: '肩膀',
    emoji: '💪',
    groups: {
      放松: ['斜方肌滚压', '枕后肌滚压'],
      活动度: ['弹力带绕肩', '棍辅助肩内外旋拉伸'],
      稳定: ['平躺握哑铃回位肱骨', '哑铃肩外旋', '绳索肩外旋'],
      力量: ['侧平举', '肩推'],
      颈肩: ['枕后肌群对抗训练'],
    },
  },
  {
    name: '手臂',
    emoji: '💪',
    groups: {
      肱二头肌: ['二头弯举', '锤式弯举'],
      '前臂/动态': ['哑铃摆动'],
      肱三头肌: ['绳索三头下拉', '身后三头撑起'],
    },
  },
  {
    name: '胸部',
    emoji: '🫀',
    groups: {
      放松: ['胸小肌滚压'],
      活动度: ['俯身翻书', '弹力带绕肩'],
      训练: ['器械 / 杠铃推胸', '哑铃上斜推', '绳索夹下胸'],
    },
  },
  {
    name: '有氧',
    emoji: '🏃',
    groups: {
      日常: ['原地高抬腿：10 min', '打拳：10 min'],
      体育中心: ['投篮', '战绳'],
    },
  },
]
```

```ts
// src/db/seed.ts
import type { TrainingDB } from './database'
import { SEED_CATALOG } from './seed-catalog'

export async function seedIfEmpty(
  db: TrainingDB,
): Promise<{ seeded: boolean }> {
  const count = await db.categories.count()
  if (count > 0) return { seeded: false }

  await db.transaction('rw', db.categories, db.exercises, async () => {
    for (let ci = 0; ci < SEED_CATALOG.length; ci++) {
      const cat = SEED_CATALOG[ci]
      const categoryId = await db.categories.add({
        name: cat.name,
        emoji: cat.emoji,
        sortOrder: ci,
      })
      let sortOrder = 0
      for (const [groupLabel, names] of Object.entries(cat.groups)) {
        for (const name of names) {
          await db.exercises.add({
            categoryId,
            name,
            groupLabel,
            sortOrder: sortOrder++,
          })
        }
      }
    }
  })
  return { seeded: true }
}
```

Update `ensureDbReady` in `database.ts`:

```ts
import { seedIfEmpty } from './seed'

export async function ensureDbReady(db: TrainingDB = getDb()): Promise<void> {
  await db.open()
  await seedIfEmpty(db)
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npm test -- src/db/seed.test.ts
```

Expected: PASS. Exercise count should be **70** (verify by counting SEED_CATALOG arrays: 脚踝 18 + 臀腿 16 + 核心 14 + 背部 6 + 肩膀 10 + 手臂 5 + 胸部 6 + 有氧 4 = 79? Recount carefully when implementing — assert against `SEED_CATALOG` reduce, not a magic number).

Manual count for implementer verification:
- 脚踝: 4+2+7+2+4 = 19
- 臀腿: 2+2+4+2+1+1+3+2+1 = 18
- 核心: 1+1+5+4+3+1 = 15
- 背部: 1+1+4 = 6
- 肩膀: 2+2+3+2+1 = 10
- 手臂: 2+1+2 = 5
- 胸部: 1+2+3 = 6
- 有氧: 2+2 = 4
- **Total: 83**

- [ ] **Step 5: Commit**

```bash
git add src/db/seed-catalog.ts src/db/seed.ts src/db/seed.test.ts src/db/database.ts
git commit -m "$(cat <<'EOF'
feat: seed exercise library on first database open

EOF
)"
```

---

### Task 4: Category + Exercise repositories

**Files:**
- Create: `src/db/categoriesRepo.ts`, `src/db/exercisesRepo.ts`, `src/db/libraryRepos.test.ts`

**Interfaces:**
- Consumes: `TrainingDB`, types
- Produces:
  - `listCategories(db)`, `createCategory(db, {name, emoji?})`, `renameCategory(db, id, name)`, `deleteCategory(db, id)` (cascade deletes exercises), `reorderCategories(db, orderedIds: number[])`
  - `listExercisesByCategory(db, categoryId)`, `createExercise(db, input)`, `updateExercise(db, id, patch)`, `deleteExercise(db, id)`
  - `deleteCategory` must delete all exercises with that `categoryId` inside one transaction

- [ ] **Step 1: Write the failing test**

```ts
// src/db/libraryRepos.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'

describe('library repos', () => {
  let db: TrainingDB
  beforeEach(async () => {
    db = createDb('test-library-repos')
    await db.delete()
    await db.open()
  })

  it('creates, renames, reorders categories and cascade-deletes exercises', async () => {
    const a = await categoriesRepo.createCategory(db, { name: '脚踝', emoji: '🦶' })
    const b = await categoriesRepo.createCategory(db, { name: '核心', emoji: '🧱' })
    await exercisesRepo.createExercise(db, {
      categoryId: a,
      name: '提踵',
      groupLabel: '肌力训练',
    })
    await categoriesRepo.reorderCategories(db, [b, a])
    const list = await categoriesRepo.listCategories(db)
    expect(list.map((c) => c.name)).toEqual(['核心', '脚踝'])

    await categoriesRepo.renameCategory(db, a, '足踝')
    expect((await db.categories.get(a))!.name).toBe('足踝')

    await categoriesRepo.deleteCategory(db, a)
    expect(await db.categories.get(a)).toBeUndefined()
    expect(await db.exercises.where('categoryId').equals(a).count()).toBe(0)
  })

  it('CRUD exercises within a category', async () => {
    const catId = await categoriesRepo.createCategory(db, { name: '手臂' })
    const id = await exercisesRepo.createExercise(db, {
      categoryId: catId,
      name: '二头弯举',
      groupLabel: '肱二头肌',
      note: '3x10',
    })
    await exercisesRepo.updateExercise(db, id, { name: '锤式弯举', note: undefined })
    const rows = await exercisesRepo.listExercisesByCategory(db, catId)
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('锤式弯举')
    await exercisesRepo.deleteExercise(db, id)
    expect(await exercisesRepo.listExercisesByCategory(db, catId)).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/db/libraryRepos.test.ts
```

Expected: FAIL — missing repo modules.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/db/categoriesRepo.ts
import type { TrainingDB } from './database'
import type { Category } from './types'

export async function listCategories(db: TrainingDB): Promise<Category[]> {
  return db.categories.orderBy('sortOrder').toArray()
}

export async function createCategory(
  db: TrainingDB,
  input: { name: string; emoji?: string },
): Promise<number> {
  const max = await db.categories.orderBy('sortOrder').last()
  const sortOrder = (max?.sortOrder ?? -1) + 1
  return db.categories.add({
    name: input.name.trim(),
    emoji: input.emoji,
    sortOrder,
  })
}

export async function renameCategory(
  db: TrainingDB,
  id: number,
  name: string,
): Promise<void> {
  await db.categories.update(id, { name: name.trim() })
}

export async function deleteCategory(db: TrainingDB, id: number): Promise<void> {
  await db.transaction('rw', db.categories, db.exercises, async () => {
    await db.exercises.where('categoryId').equals(id).delete()
    await db.categories.delete(id)
  })
}

export async function reorderCategories(
  db: TrainingDB,
  orderedIds: number[],
): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    await Promise.all(
      orderedIds.map((id, index) => db.categories.update(id, { sortOrder: index })),
    )
  })
}
```

```ts
// src/db/exercisesRepo.ts
import type { TrainingDB } from './database'
import type { Exercise } from './types'

export async function listExercisesByCategory(
  db: TrainingDB,
  categoryId: number,
): Promise<Exercise[]> {
  return db.exercises.where('categoryId').equals(categoryId).sortBy('sortOrder')
}

export async function createExercise(
  db: TrainingDB,
  input: {
    categoryId: number
    name: string
    groupLabel: string
    note?: string
  },
): Promise<number> {
  const siblings = await db.exercises.where('categoryId').equals(input.categoryId).toArray()
  const sortOrder =
    siblings.reduce((m, e) => Math.max(m, e.sortOrder), -1) + 1
  return db.exercises.add({
    categoryId: input.categoryId,
    name: input.name.trim(),
    groupLabel: input.groupLabel.trim(),
    note: input.note?.trim() || undefined,
    sortOrder,
  })
}

export async function updateExercise(
  db: TrainingDB,
  id: number,
  patch: Partial<Pick<Exercise, 'name' | 'groupLabel' | 'note' | 'sortOrder'>>,
): Promise<void> {
  const next: Record<string, unknown> = { ...patch }
  if (typeof patch.name === 'string') next.name = patch.name.trim()
  if (typeof patch.groupLabel === 'string') next.groupLabel = patch.groupLabel.trim()
  if (patch.note !== undefined) next.note = patch.note?.trim() || undefined
  await db.exercises.update(id, next)
}

export async function deleteExercise(db: TrainingDB, id: number): Promise<void> {
  await db.exercises.delete(id)
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npm test -- src/db/libraryRepos.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/db/categoriesRepo.ts src/db/exercisesRepo.ts src/db/libraryRepos.test.ts
git commit -m "$(cat <<'EOF'
feat: add category and exercise repositories

EOF
)"
```

---

### Task 5: Session repository (today checklist core)

**Files:**
- Create: `src/db/sessionsRepo.ts`, `src/db/sessionsRepo.test.ts`, `src/lib/dates.ts`, `src/lib/dates.test.ts`

**Interfaces:**
- Consumes: DB, exercises, categories
- Produces:
  - `todayYmd(): string` → local `YYYY-MM-DD`
  - `getOrCreateSession(db, date: string): Promise<Session>`
  - `listSessionItems(db, sessionId): Promise<SessionItem[]>` sorted by `sortOrder`
  - `addExercisesToSession(db, sessionId, exerciseIds: number[]): Promise<{ added: number; skipped: number }>` — skips duplicates; snapshots `name`, `categoryName`, `groupLabel` from live library
  - `setItemCompleted(db, itemId, completed: boolean)`
  - `setItemNote(db, itemId, note: string | undefined)`
  - `deleteItem(db, itemId)`
  - `reorderItems(db, sessionId, orderedItemIds: number[])`
  - `getSessionProgress(items): { completed: number; total: number }`
  - When exercise missing at add time: skip that id (count as skipped)

- [ ] **Step 1: Write failing tests**

```ts
// src/lib/dates.test.ts
import { describe, it, expect } from 'vitest'
import { todayYmd } from './dates'

describe('todayYmd', () => {
  it('returns YYYY-MM-DD', () => {
    expect(todayYmd()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
```

```ts
// src/db/sessionsRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'
import * as sessionsRepo from './sessionsRepo'

describe('sessionsRepo', () => {
  let db: TrainingDB
  let exerciseId: number

  beforeEach(async () => {
    db = createDb('test-sessions-repo')
    await db.delete()
    await db.open()
    const catId = await categoriesRepo.createCategory(db, { name: '核心' })
    exerciseId = await exercisesRepo.createExercise(db, {
      categoryId: catId,
      name: '死虫',
      groupLabel: '核心稳定',
    })
  })

  it('getOrCreateSession is unique per date', async () => {
    const a = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const b = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    expect(a.id).toBe(b.id)
  })

  it('adds exercises with snapshots and blocks duplicates', async () => {
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const first = await sessionsRepo.addExercisesToSession(db, session.id!, [exerciseId])
    expect(first.added).toBe(1)
    const second = await sessionsRepo.addExercisesToSession(db, session.id!, [exerciseId])
    expect(second.added).toBe(0)
    expect(second.skipped).toBe(1)

    const items = await sessionsRepo.listSessionItems(db, session.id!)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      name: '死虫',
      categoryName: '核心',
      groupLabel: '核心稳定',
      completed: false,
      exerciseId,
    })

    await sessionsRepo.setItemCompleted(db, items[0].id!, true)
    await sessionsRepo.setItemNote(db, items[0].id!, '3x10')
    const updated = await sessionsRepo.listSessionItems(db, session.id!)
    expect(updated[0].completed).toBe(true)
    expect(updated[0].note).toBe('3x10')

    await sessionsRepo.deleteItem(db, items[0].id!)
    expect(await sessionsRepo.listSessionItems(db, session.id!)).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test -- src/lib/dates.test.ts src/db/sessionsRepo.test.ts
```

Expected: FAIL — modules missing.

- [ ] **Step 3: Implement**

```ts
// src/lib/dates.ts
export function todayYmd(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
```

```ts
// src/db/sessionsRepo.ts
import type { TrainingDB } from './database'
import type { Session, SessionItem } from './types'

export async function getOrCreateSession(
  db: TrainingDB,
  date: string,
): Promise<Session> {
  const existing = await db.sessions.where('date').equals(date).first()
  if (existing) return existing
  const now = Date.now()
  const id = await db.sessions.add({
    date,
    createdAt: now,
    updatedAt: now,
  })
  return (await db.sessions.get(id))!
}

export async function listSessionItems(
  db: TrainingDB,
  sessionId: number,
): Promise<SessionItem[]> {
  return db.sessionItems.where('sessionId').equals(sessionId).sortBy('sortOrder')
}

export async function addExercisesToSession(
  db: TrainingDB,
  sessionId: number,
  exerciseIds: number[],
): Promise<{ added: number; skipped: number }> {
  let added = 0
  let skipped = 0
  await db.transaction(
    'rw',
    db.sessionItems,
    db.sessions,
    db.exercises,
    db.categories,
    async () => {
      const existing = await db.sessionItems.where('sessionId').equals(sessionId).toArray()
      const existingIds = new Set(
        existing.map((i) => i.exerciseId).filter((id): id is number => id != null),
      )
      let sortOrder =
        existing.reduce((m, i) => Math.max(m, i.sortOrder), -1) + 1

      for (const exerciseId of exerciseIds) {
        if (existingIds.has(exerciseId)) {
          skipped++
          continue
        }
        const exercise = await db.exercises.get(exerciseId)
        if (!exercise) {
          skipped++
          continue
        }
        const category = await db.categories.get(exercise.categoryId)
        await db.sessionItems.add({
          sessionId,
          exerciseId,
          name: exercise.name,
          categoryName: category?.name ?? '未分类',
          groupLabel: exercise.groupLabel,
          completed: false,
          sortOrder: sortOrder++,
        })
        existingIds.add(exerciseId)
        added++
      }
      await db.sessions.update(sessionId, { updatedAt: Date.now() })
    },
  )
  return { added, skipped }
}

export async function setItemCompleted(
  db: TrainingDB,
  itemId: number,
  completed: boolean,
): Promise<void> {
  const item = await db.sessionItems.get(itemId)
  if (!item) return
  await db.sessionItems.update(itemId, { completed })
  await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
}

export async function setItemNote(
  db: TrainingDB,
  itemId: number,
  note: string | undefined,
): Promise<void> {
  const item = await db.sessionItems.get(itemId)
  if (!item) return
  await db.sessionItems.update(itemId, {
    note: note?.trim() ? note.trim() : undefined,
  })
  await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
}

export async function deleteItem(db: TrainingDB, itemId: number): Promise<void> {
  const item = await db.sessionItems.get(itemId)
  if (!item) return
  await db.sessionItems.delete(itemId)
  await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
}

export async function reorderItems(
  db: TrainingDB,
  sessionId: number,
  orderedItemIds: number[],
): Promise<void> {
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    await Promise.all(
      orderedItemIds.map((id, index) =>
        db.sessionItems.update(id, { sortOrder: index }),
      ),
    )
    await db.sessions.update(sessionId, { updatedAt: Date.now() })
  })
}

export function getSessionProgress(items: SessionItem[]): {
  completed: number
  total: number
} {
  return {
    completed: items.filter((i) => i.completed).length,
    total: items.length,
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- src/lib/dates.test.ts src/db/sessionsRepo.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/dates.ts src/lib/dates.test.ts src/db/sessionsRepo.ts src/db/sessionsRepo.test.ts
git commit -m "$(cat <<'EOF'
feat: add session checklist repository

EOF
)"
```

---

### Task 6: Templates + copy day (覆盖 / 追加)

**Files:**
- Create: `src/db/templatesRepo.ts`, `src/db/templatesRepo.test.ts`
- Modify: `src/db/sessionsRepo.ts` (add `replaceSessionItems` / `appendFromSession` helpers used by templates)

**Interfaces:**
- Consumes: sessionsRepo, exercises
- Produces:
  - `listTemplates(db)`, `saveSessionAsTemplate(db, sessionId, name)`, `deleteTemplate(db, id)`
  - `applyTemplate(db, templateId, targetDate, mode: 'overwrite' | 'append'): Promise<{ added: number; skippedMissing: number; notice?: string }>`
  - `copySessionToDate(db, sourceDate, targetDate, mode: 'overwrite' | 'append'): Promise<{ added: number }>`
  - Apply template: resolve live exercise by `exerciseId`; if missing, skip and set `notice` like `已跳过 N 个已删除动作`
  - Overwrite: delete all target session items, then write new ones (still no duplicate exerciseIds within result)
  - Append: use `addExercisesToSession` / equivalent; skip duplicates
  - Copy day: copy snapshots from source items (preserve completed? **No** — new day items start `completed: false`; copy name/categoryName/groupLabel/exerciseId/note optional — **copy note: no**, keep checklist clean; copy exerciseId + snapshots only)

- [ ] **Step 1: Write the failing test**

```ts
// src/db/templatesRepo.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'
import * as sessionsRepo from './sessionsRepo'
import * as templatesRepo from './templatesRepo'

describe('templatesRepo', () => {
  let db: TrainingDB
  let ex1: number
  let ex2: number

  beforeEach(async () => {
    db = createDb('test-templates-repo')
    await db.delete()
    await db.open()
    const cat = await categoriesRepo.createCategory(db, { name: '有氧' })
    ex1 = await exercisesRepo.createExercise(db, {
      categoryId: cat, name: '投篮', groupLabel: '体育中心',
    })
    ex2 = await exercisesRepo.createExercise(db, {
      categoryId: cat, name: '战绳', groupLabel: '体育中心',
    })
    const s = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    await sessionsRepo.addExercisesToSession(db, s.id!, [ex1, ex2])
  })

  it('saves template and applies with overwrite/append', async () => {
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const tplId = await templatesRepo.saveSessionAsTemplate(db, source.id!, '上肢日')
    const overwrite = await templatesRepo.applyTemplate(
      db, tplId, '2026-07-29', 'overwrite',
    )
    expect(overwrite.added).toBe(2)
    let items = await sessionsRepo.listSessionItems(
      db, (await sessionsRepo.getOrCreateSession(db, '2026-07-29')).id!,
    )
    expect(items.map((i) => i.name).sort()).toEqual(['投篮', '战绳'])

    // append duplicate-skipped
    const append = await templatesRepo.applyTemplate(
      db, tplId, '2026-07-29', 'append',
    )
    expect(append.added).toBe(0)
  })

  it('copies a past day and skips missing exercises on template apply', async () => {
    await templatesRepo.copySessionToDate(db, '2026-07-28', '2026-07-30', 'overwrite')
    const target = await sessionsRepo.getOrCreateSession(db, '2026-07-30')
    expect(await sessionsRepo.listSessionItems(db, target.id!)).toHaveLength(2)

    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const tplId = await templatesRepo.saveSessionAsTemplate(db, source.id!, '残缺')
    await exercisesRepo.deleteExercise(db, ex1)
    const result = await templatesRepo.applyTemplate(
      db, tplId, '2026-07-31', 'overwrite',
    )
    expect(result.skippedMissing).toBe(1)
    expect(result.added).toBe(1)
    expect(result.notice).toContain('1')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/db/templatesRepo.test.ts
```

Expected: FAIL — missing module.

- [ ] **Step 3: Implement `templatesRepo.ts`**

```ts
// src/db/templatesRepo.ts
import type { TrainingDB } from './database'
import type { Template } from './types'
import {
  addExercisesToSession,
  getOrCreateSession,
  listSessionItems,
} from './sessionsRepo'

export async function listTemplates(db: TrainingDB): Promise<Template[]> {
  return db.templates.orderBy('createdAt').reverse().toArray()
}

export async function saveSessionAsTemplate(
  db: TrainingDB,
  sessionId: number,
  name: string,
): Promise<number> {
  const items = await listSessionItems(db, sessionId)
  return db.templates.add({
    name: name.trim(),
    createdAt: Date.now(),
    items: items
      .filter((i) => i.exerciseId != null)
      .map((i) => ({
        exerciseId: i.exerciseId!,
        nameSnapshot: i.name,
      })),
  })
}

export async function deleteTemplate(db: TrainingDB, id: number): Promise<void> {
  await db.templates.delete(id)
}

async function clearSessionItems(db: TrainingDB, sessionId: number): Promise<void> {
  await db.sessionItems.where('sessionId').equals(sessionId).delete()
  await db.sessions.update(sessionId, { updatedAt: Date.now() })
}

export async function applyTemplate(
  db: TrainingDB,
  templateId: number,
  targetDate: string,
  mode: 'overwrite' | 'append',
): Promise<{ added: number; skippedMissing: number; notice?: string }> {
  const template = await db.templates.get(templateId)
  if (!template) throw new Error('模板不存在')
  const session = await getOrCreateSession(db, targetDate)
  if (mode === 'overwrite') await clearSessionItems(db, session.id!)

  const liveIds: number[] = []
  let skippedMissing = 0
  for (const item of template.items) {
    const ex = await db.exercises.get(item.exerciseId)
    if (!ex) skippedMissing++
    else liveIds.push(item.exerciseId)
  }
  const { added } = await addExercisesToSession(db, session.id!, liveIds)
  const notice =
    skippedMissing > 0 ? `已跳过 ${skippedMissing} 个已删除动作` : undefined
  return { added, skippedMissing, notice }
}

export async function copySessionToDate(
  db: TrainingDB,
  sourceDate: string,
  targetDate: string,
  mode: 'overwrite' | 'append',
): Promise<{ added: number }> {
  const source = await db.sessions.where('date').equals(sourceDate).first()
  if (!source) return { added: 0 }
  const sourceItems = await listSessionItems(db, source.id!)
  const target = await getOrCreateSession(db, targetDate)
  if (mode === 'overwrite') await clearSessionItems(db, target.id!)

  const exerciseIds = sourceItems
    .map((i) => i.exerciseId)
    .filter((id): id is number => id != null)

  // Prefer live resolve via exerciseIds; for items whose exercise was deleted,
  // re-insert snapshot-only rows when overwrite/append would otherwise lose them.
  const { added } = await addExercisesToSession(db, target.id!, exerciseIds)

  const existing = await listSessionItems(db, target.id!)
  const existingKeys = new Set(existing.map((i) => i.exerciseId ?? `name:${i.name}`))
  let sortOrder = existing.reduce((m, i) => Math.max(m, i.sortOrder), -1) + 1
  let snapshotAdded = 0
  for (const item of sourceItems) {
    if (item.exerciseId != null) continue
    const key = `name:${item.name}`
    if (existingKeys.has(key)) continue
    await db.sessionItems.add({
      sessionId: target.id!,
      exerciseId: null,
      name: item.name,
      categoryName: item.categoryName,
      groupLabel: item.groupLabel,
      completed: false,
      sortOrder: sortOrder++,
    })
    snapshotAdded++
  }
  return { added: added + snapshotAdded }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npm test -- src/db/templatesRepo.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/db/templatesRepo.ts src/db/templatesRepo.test.ts src/db/sessionsRepo.ts
git commit -m "$(cat <<'EOF'
feat: add templates and copy-day with overwrite or append

EOF
)"
```

---

### Task 7: History stats

**Files:**
- Create: `src/db/stats.ts`, `src/db/stats.test.ts`

**Interfaces:**
- Consumes: sessions + sessionItems
- Produces:
  - `listSessionsWithProgress(db): Promise<Array<{ session: Session; completed: number; total: number; rate: number }>>` newest-first (`date` desc)
  - `aggregateStats(db, asOfDate: string): Promise<{ avg7: number; avg30: number; trainingDays: number; totalCompleted: number }>`
  - Rates are 0–1 floats; empty window → `avg7`/`avg30` = 0
  - A training day = session with `total > 0`
  - Window: sessions with `date` in `[asOfDate-6, asOfDate]` inclusive for 7d; similarly 30d; average of per-session rates among sessions that have `total > 0` in window (sessions with 0 items excluded from average denominator)

- [ ] **Step 1: Write the failing test**

```ts
// src/db/stats.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'
import * as sessionsRepo from './sessionsRepo'
import { aggregateStats, listSessionsWithProgress } from './stats'

describe('stats', () => {
  let db: TrainingDB
  beforeEach(async () => {
    db = createDb('test-stats')
    await db.delete()
    await db.open()
    const cat = await categoriesRepo.createCategory(db, { name: '核心' })
    const ex = await exercisesRepo.createExercise(db, {
      categoryId: cat, name: '死虫', groupLabel: '核心稳定',
    })
    const s1 = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    await sessionsRepo.addExercisesToSession(db, s1.id!, [ex])
    const items = await sessionsRepo.listSessionItems(db, s1.id!)
    await sessionsRepo.setItemCompleted(db, items[0].id!, true)

    const s2 = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    await sessionsRepo.addExercisesToSession(db, s2.id!, [ex])
    // 0/1 completed
  })

  it('lists sessions newest first with progress', async () => {
    const list = await listSessionsWithProgress(db)
    expect(list[0].session.date).toBe('2026-07-29')
    expect(list[0]).toMatchObject({ completed: 0, total: 1, rate: 0 })
    expect(list[1]).toMatchObject({ completed: 1, total: 1, rate: 1 })
  })

  it('aggregates 7/30 day averages', async () => {
    const stats = await aggregateStats(db, '2026-07-29')
    expect(stats.trainingDays).toBe(2)
    expect(stats.totalCompleted).toBe(1)
    expect(stats.avg7).toBe(0.5)
    expect(stats.avg30).toBe(0.5)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/db/stats.test.ts
```

Expected: FAIL — missing module.

- [ ] **Step 3: Implement `stats.ts`**

```ts
// src/db/stats.ts
import type { TrainingDB } from './database'
import type { Session } from './types'
import { listSessionItems, getSessionProgress } from './sessionsRepo'

function shiftDate(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + deltaDays)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

export async function listSessionsWithProgress(db: TrainingDB) {
  const sessions = await db.sessions.orderBy('date').reverse().toArray()
  const result: Array<{
    session: Session
    completed: number
    total: number
    rate: number
  }> = []
  for (const session of sessions) {
    const items = await listSessionItems(db, session.id!)
    const { completed, total } = getSessionProgress(items)
    result.push({
      session,
      completed,
      total,
      rate: total === 0 ? 0 : completed / total,
    })
  }
  return result
}

export async function aggregateStats(db: TrainingDB, asOfDate: string) {
  const rows = await listSessionsWithProgress(db)
  const withItems = rows.filter((r) => r.total > 0)
  const inWindow = (days: number) => {
    const start = shiftDate(asOfDate, -(days - 1))
    return withItems.filter(
      (r) => r.session.date >= start && r.session.date <= asOfDate,
    )
  }
  const avg = (list: typeof withItems) =>
    list.length === 0
      ? 0
      : list.reduce((s, r) => s + r.rate, 0) / list.length

  const allCompleted = withItems.reduce((s, r) => s + r.completed, 0)
  return {
    avg7: avg(inWindow(7)),
    avg30: avg(inWindow(30)),
    trainingDays: withItems.length,
    totalCompleted: allCompleted,
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npm test -- src/db/stats.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/db/stats.ts src/db/stats.test.ts
git commit -m "$(cat <<'EOF'
feat: add history completion stats helpers

EOF
)"
```

---

### Task 8: DB status + App shell navigation

**Files:**
- Create: `src/lib/dbStatus.ts`, `src/components/AppShell.tsx`, `src/components/ErrorBanner.tsx`
- Modify: `src/main.tsx`, `src/App.tsx`, `src/styles.css`

**Interfaces:**
- Consumes: `ensureDbReady`, `getDb`
- Produces:
  - `type ViewId = 'today' | 'library' | 'history'`
  - `App` holds `{ view, selectedDate, dbError }`
  - `ErrorBanner` shows persistent top message when `dbError` set; parent disables mutating controls when error
  - Sidebar labels: app title `每日训练`, nav `今日` / `动作库` / `历史`
  - Main area renders placeholder headings until later tasks: `今日训练` / `动作库` / `历史统计`

- [ ] **Step 1: Write a failing RTL test for shell nav**

```ts
// src/App.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('./db/database', () => ({
  getDb: () => ({}),
  ensureDbReady: vi.fn().mockResolvedValue(undefined),
}))

import App from './App'

describe('App shell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('switches views from sidebar', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByRole('heading', { name: '今日训练' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '动作库' }))
    expect(screen.getByRole('heading', { name: '动作库' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '历史' }))
    expect(screen.getByRole('heading', { name: '历史统计' })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/App.test.tsx
```

Expected: FAIL — missing nav / headings.

- [ ] **Step 3: Implement shell**

```tsx
// src/lib/dbStatus.ts
export type DbStatus = { ok: true } | { ok: false; message: string }

export function dbUnavailableMessage(err: unknown): string {
  const detail = err instanceof Error ? err.message : String(err)
  return `本地数据库不可用：${detail}。只读查看受限，修改操作已禁用。`
}
```

```tsx
// src/components/ErrorBanner.tsx
export function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="error-banner">
      {message}
    </div>
  )
}
```

```tsx
// src/components/AppShell.tsx
import type { ReactNode } from 'react'

export type ViewId = 'today' | 'library' | 'history'

const NAV: { id: ViewId; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'library', label: '动作库' },
  { id: 'history', label: '历史' },
]

export function AppShell(props: {
  view: ViewId
  onNavigate: (view: ViewId) => void
  banner?: string
  children: ReactNode
}) {
  return (
    <div className="app-shell">
      {props.banner ? <ErrorBanner message={props.banner} /> : null}
      <aside className="sidebar">
        <div className="app-title">每日训练</div>
        <nav>
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={props.view === item.id ? 'nav-item active' : 'nav-item'}
              onClick={() => props.onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="main">{props.children}</main>
    </div>
  )
}

import { ErrorBanner } from './ErrorBanner'
```

Fix import order in the real file (ErrorBanner import at top).

```tsx
// src/App.tsx
import { useEffect, useState } from 'react'
import { AppShell, type ViewId } from './components/AppShell'
import { ensureDbReady, getDb } from './db/database'
import { dbUnavailableMessage } from './lib/dbStatus'
import { todayYmd } from './lib/dates'

export default function App() {
  const [view, setView] = useState<ViewId>('today')
  const [selectedDate, setSelectedDate] = useState(todayYmd)
  const [ready, setReady] = useState(false)
  const [dbError, setDbError] = useState<string | undefined>()
  const mutatingDisabled = Boolean(dbError)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        await ensureDbReady(getDb())
        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) {
          setDbError(dbUnavailableMessage(err))
          setReady(true)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  if (!ready) return <div className="boot">加载中…</div>

  return (
    <AppShell view={view} onNavigate={setView} banner={dbError}>
      {view === 'today' && (
        <div>
          <h1>今日训练</h1>
          <p data-testid="selected-date">{selectedDate}</p>
          {/* TodayView wired in Task 9 */}
        </div>
      )}
      {view === 'library' && <h1>动作库</h1>}
      {view === 'history' && <h1>历史统计</h1>}
      {/* keep selectedDate / setSelectedDate / mutatingDisabled for later tasks */}
      <span hidden>{String(mutatingDisabled)}{setSelectedDate.name}</span>
    </AppShell>
  )
}
```

Add desktop CSS in `src/styles.css`: dark sidebar ~220px, main flex fill, error banner full width top, active nav highlight. No purple gradient themes; keep simple neutral desktop chrome.

Wire `main.tsx` to import `./styles.css`.

- [ ] **Step 4: Run test to verify it passes**

```bash
npm test -- src/App.test.tsx
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/dbStatus.ts src/components/AppShell.tsx src/components/ErrorBanner.tsx src/App.tsx src/App.test.tsx src/main.tsx src/styles.css
git commit -m "$(cat <<'EOF'
feat: add app shell navigation and DB error banner

EOF
)"
```

---

### Task 9: Today view — checklist + empty CTAs

**Files:**
- Create: `src/views/TodayView.tsx`, `src/components/today/SessionItemRow.tsx`, `src/views/TodayView.test.tsx`
- Modify: `src/App.tsx` (render `TodayView`)
- Create: `src/components/ConfirmDialog.tsx` (shared)

**Interfaces:**
- Consumes: `sessionsRepo`, `getDb`, `todayYmd`
- Produces: `TodayView` props:
  ```ts
  {
    date: string
    onDateChange: (date: string) => void
    mutatingDisabled: boolean
    onOpenAdd: () => void
    onOpenCopy: () => void
  }
  ```
  (Modals can be owned by TodayView internal state instead — preferred: TodayView owns modal open flags.)
- Header: date `<input type="date">`, text `已完成 n / m`, buttons `从库添加`, `复制/模板`
- List grouped by `categoryName` (stable order: first appearance in sortOrder)
- Row: checkbox, name, note input, delete (confirm)
- Empty: show CTA buttons to open the two modals
- Completing/deleting/noting call repos and refresh

- [ ] **Step 1: Write failing test (repo-mocked or real fake-indexeddb)**

Prefer real DB with seed for integration-style unit test:

```tsx
// src/views/TodayView.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import * as sessionsRepo from '../db/sessionsRepo'
import { TodayView } from './TodayView'

// Note: TodayView should accept an optional `db` prop for tests; production uses getDb().

describe('TodayView', () => {
  beforeEach(async () => {
    const db = createDb('test-today-view')
    await db.delete()
    await ensureDbReady(db)
  })

  it('shows empty CTAs then completes an item', async () => {
    const user = userEvent.setup()
    const db = createDb('test-today-view')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const anyEx = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, session.id!, [anyEx!.id!])

    render(
      <TodayView
        db={db}
        date="2026-07-29"
        onDateChange={() => {}}
        mutatingDisabled={false}
      />,
    )

    expect(await screen.findByText(/已完成 0 \/ 1/)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox'))
    expect(await screen.findByText(/已完成 1 \/ 1/)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/views/TodayView.test.tsx
```

Expected: FAIL — `TodayView` missing.

- [ ] **Step 3: Implement TodayView + SessionItemRow + ConfirmDialog**

Implement:
- Load session + items on `date` / refresh after mutations
- Group items with `Map<string, SessionItem[]>` preserving category order
- `ConfirmDialog`: `{ open, title, message, confirmLabel, onConfirm, onCancel }`
- Delete item uses confirm 「删除该动作？」
- Disable mutate controls when `mutatingDisabled`
- Leave modal stubs: buttons set local state `addOpen` / `copyOpen`; render nothing yet (Task 10–11)

Wire in `App.tsx`:

```tsx
<TodayView
  date={selectedDate}
  onDateChange={setSelectedDate}
  mutatingDisabled={mutatingDisabled}
/>
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npm test -- src/views/TodayView.test.tsx
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/views/TodayView.tsx src/views/TodayView.test.tsx src/components/today/SessionItemRow.tsx src/components/ConfirmDialog.tsx src/App.tsx
git commit -m "$(cat <<'EOF'
feat: build today checklist view with complete and delete

EOF
)"
```

---

### Task 10: 从库添加 modal

**Files:**
- Create: `src/components/today/AddFromLibraryModal.tsx`, `src/components/today/AddFromLibraryModal.test.tsx`
- Modify: `src/views/TodayView.tsx`

**Interfaces:**
- Consumes: `listCategories`, `listExercisesByCategory`, `addExercisesToSession`
- Produces: modal flow:
  1. Pick category (first-level)
  2. Show exercises grouped by `groupLabel`; multi-select checkboxes
  3. Exercises already on today (`exerciseId` in session): disabled + marked `已添加`
  4. Confirm → `addExercisesToSession` → close → parent refresh
- Props: `{ open, onClose, db, sessionId, existingExerciseIds: number[], mutatingDisabled }`

- [ ] **Step 1: Write failing test**

```tsx
// src/components/today/AddFromLibraryModal.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../../db/database'
import * as sessionsRepo from '../../db/sessionsRepo'
import { AddFromLibraryModal } from './AddFromLibraryModal'

describe('AddFromLibraryModal', () => {
  beforeEach(async () => {
    const db = createDb('test-add-modal')
    await db.delete()
    await ensureDbReady(db)
  })

  it('adds selected exercises from a category', async () => {
    const user = userEvent.setup()
    const db = createDb('test-add-modal')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const onAdded = vi.fn()
    // import { vi } from 'vitest' at top

    render(
      <AddFromLibraryModal
        open
        onClose={() => {}}
        onAdded={onAdded}
        db={db}
        sessionId={session.id!}
        existingExerciseIds={[]}
        mutatingDisabled={false}
      />,
    )

    await user.click(await screen.findByRole('button', { name: /脚踝/ }))
    const checkbox = await screen.findByRole('checkbox', { name: /提踵/ })
    await user.click(checkbox)
    await user.click(screen.getByRole('button', { name: '确认添加' }))
    expect(onAdded).toHaveBeenCalled()
    const items = await sessionsRepo.listSessionItems(db, session.id!)
    expect(items.some((i) => i.name === '提踵')).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/components/today/AddFromLibraryModal.test.tsx
```

Expected: FAIL — component missing.

- [ ] **Step 3: Implement modal + wire into TodayView**

UI copy:
- Title: `从库添加`
- Category list buttons use `emoji + name`
- Confirm: `确认添加`
- Cancel: `取消`

- [ ] **Step 4: Run tests**

```bash
npm test -- src/components/today/AddFromLibraryModal.test.tsx src/views/TodayView.test.tsx
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/today/AddFromLibraryModal.tsx src/components/today/AddFromLibraryModal.test.tsx src/views/TodayView.tsx
git commit -m "$(cat <<'EOF'
feat: add from-library modal for today session

EOF
)"
```

---

### Task 11: 复制/模板 modal

**Files:**
- Create: `src/components/today/CopyTemplateModal.tsx`, `src/components/today/CopyTemplateModal.test.tsx`
- Modify: `src/views/TodayView.tsx`
- Create/reuse: `ConfirmDialog` for 覆盖 confirmation

**Interfaces:**
- Tabs or sections: `复制某天` | `套用模板` | `保存为模板`
- Copy: date input + mode 覆盖/追加; if target has items and mode=覆盖 → confirm 「将覆盖今日清单，是否继续？」
- Apply template: select from `listTemplates` + mode; same overwrite confirm
- Save: text field + `保存` → `saveSessionAsTemplate`
- Show `notice` from applyTemplate if present (inline text)
- Props: `{ open, onClose, db, date, sessionId, hasItems, onApplied, mutatingDisabled }`

- [ ] **Step 1: Write failing test**

```tsx
// src/components/today/CopyTemplateModal.test.tsx
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../../db/database'
import * as sessionsRepo from '../../db/sessionsRepo'
import * as templatesRepo from '../../db/templatesRepo'
import { CopyTemplateModal } from './CopyTemplateModal'

describe('CopyTemplateModal', () => {
  beforeEach(async () => {
    const db = createDb('test-copy-modal')
    await db.delete()
    await ensureDbReady(db)
  })

  it('saves current day as template', async () => {
    const user = userEvent.setup()
    const db = createDb('test-copy-modal')
    await db.open()
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const ex = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, session.id!, [ex!.id!])

    render(
      <CopyTemplateModal
        open
        onClose={() => {}}
        onApplied={() => {}}
        db={db}
        date="2026-07-29"
        sessionId={session.id!}
        hasItems
        mutatingDisabled={false}
      />,
    )

    await user.click(screen.getByRole('tab', { name: '保存为模板' }))
    await user.type(screen.getByLabelText('模板名称'), '测试模板')
    await user.click(screen.getByRole('button', { name: '保存' }))
    const list = await templatesRepo.listTemplates(db)
    expect(list.some((t) => t.name === '测试模板')).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/components/today/CopyTemplateModal.test.tsx
```

Expected: FAIL — component missing.

- [ ] **Step 3: Implement modal + wire**

Labels: `复制/模板`, `复制某天`, `套用模板`, `保存为模板`, `覆盖`, `追加`, `应用`, `取消`.

- [ ] **Step 4: Run tests**

```bash
npm test -- src/components/today/CopyTemplateModal.test.tsx
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/today/CopyTemplateModal.tsx src/components/today/CopyTemplateModal.test.tsx src/views/TodayView.tsx
git commit -m "$(cat <<'EOF'
feat: add copy-day and template modal

EOF
)"
```

---

### Task 12: Drag-and-drop reorder on today

**Files:**
- Create: `src/components/today/SortableSessionList.tsx`
- Modify: `src/views/TodayView.tsx`, `src/components/today/SessionItemRow.tsx`
- Test: `src/db/sessionsRepo.test.ts` (already has reorder — add if missing)

**Interfaces:**
- Consumes: `reorderItems(db, sessionId, orderedIds)`
- Produces: DnD within the **flat day list** (not across separate category lists independently — flatten display order; after drop, persist full order; regroup visually by categoryName still based on each item's snapshot, OR reorder only within category groups)

**Locked UX choice for implementer (from spec: “Drag-and-drop reorder within the day”):** implement **global day order** (single sortable list). Visual grouping headers are sticky labels by category but sortOrder is global; when rendering grouped, sort all items by sortOrder then insert headers when categoryName changes.

- [ ] **Step 1: Write failing test for reorderItems if not present**

```ts
it('reorders items', async () => {
  const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
  const cat = await categoriesRepo.createCategory(db, { name: 'T' })
  const a = await exercisesRepo.createExercise(db, { categoryId: cat, name: 'A', groupLabel: 'g' })
  const b = await exercisesRepo.createExercise(db, { categoryId: cat, name: 'B', groupLabel: 'g' })
  await sessionsRepo.addExercisesToSession(db, session.id!, [a, b])
  const items = await sessionsRepo.listSessionItems(db, session.id!)
  await sessionsRepo.reorderItems(db, session.id!, [items[1].id!, items[0].id!])
  const next = await sessionsRepo.listSessionItems(db, session.id!)
  expect(next.map((i) => i.name)).toEqual(['B', 'A'])
})
```

Add this to `sessionsRepo.test.ts` if Task 5 omitted it.

- [ ] **Step 2: Run test — fail only if reorder unimplemented; else pass and proceed to UI**

- [ ] **Step 3: Implement SortableSessionList with @dnd-kit**

```tsx
// Use DndContext + SortableContext + useSortable on each row.
// onDragEnd → arrayMove → reorderItems(db, sessionId, ids) → onReordered()
```

- [ ] **Step 4: Manual verify via `npm run dev`** — drag two items; refresh; order persists.

Also run:

```bash
npm test
```

Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/today/SortableSessionList.tsx src/views/TodayView.tsx src/components/today/SessionItemRow.tsx src/db/sessionsRepo.test.ts
git commit -m "$(cat <<'EOF'
feat: enable drag-and-drop reorder for today items

EOF
)"
```

---

### Task 13: 动作库 view (full CRUD)

**Files:**
- Create: `src/views/LibraryView.tsx`, `src/components/library/CategoryPanel.tsx`, `src/components/library/ExercisePanel.tsx`, `src/views/LibraryView.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Category panel: list with add / rename / delete / reorder (up/down buttons are enough — YAGNI vs full DnD)
- Delete category with children: ConfirmDialog 「分类下仍有动作，删除后不可恢复。是否继续？」 then `deleteCategory`
- Exercise panel for selected category: group by `groupLabel`; add form (name, groupLabel free text, note); edit; delete with confirm
- Props: `{ db, mutatingDisabled }`

- [ ] **Step 1: Write failing test**

```tsx
// src/views/LibraryView.test.tsx
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import { LibraryView } from './LibraryView'

describe('LibraryView', () => {
  beforeEach(async () => {
    const db = createDb('test-library-view')
    await db.delete()
    await ensureDbReady(db)
  })

  it('shows seeded categories and allows adding an exercise', async () => {
    const user = userEvent.setup()
    const db = createDb('test-library-view')
    await db.open()
    render(<LibraryView db={db} mutatingDisabled={false} />)

    await user.click(await screen.findByRole('button', { name: /脚踝/ }))
    expect(await screen.findByText('提踵')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '添加动作' }))
    await user.type(screen.getByLabelText('动作名称'), '新测试动作')
    await user.type(screen.getByLabelText('分组'), '放松')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText('新测试动作')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/views/LibraryView.test.tsx
```

Expected: FAIL — view missing.

- [ ] **Step 3: Implement LibraryView panels + wire App**

Empty category: CTA `添加动作`.

- [ ] **Step 4: Run test**

```bash
npm test -- src/views/LibraryView.test.tsx
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/views/LibraryView.tsx src/views/LibraryView.test.tsx src/components/library/CategoryPanel.tsx src/components/library/ExercisePanel.tsx src/App.tsx
git commit -m "$(cat <<'EOF'
feat: build editable exercise library view

EOF
)"
```

---

### Task 14: 历史统计 view + navigate to date

**Files:**
- Create: `src/views/HistoryView.tsx`, `src/components/history/StatsCards.tsx`, `src/components/history/SessionHistoryList.tsx`, `src/views/HistoryView.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- `StatsCards`: show `近7日平均完成率`, `近30日平均完成率`, `训练天数`, `完成项总数` (format rates as percent integers)
- `SessionHistoryList`: newest-first rows — date, `n/m`, rate + progress bar; click → `onOpenDate(date)` 
- App: `onOpenDate` sets `selectedDate` and `view` to `'today'`
- Only list sessions that exist (created when visited/written)

- [x] **Step 1: Write failing test**

```tsx
// src/views/HistoryView.test.tsx
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createDb, ensureDbReady } from '../db/database'
import * as sessionsRepo from '../db/sessionsRepo'
import { HistoryView } from './HistoryView'

describe('HistoryView', () => {
  beforeEach(async () => {
    const db = createDb('test-history-view')
    await db.delete()
    await ensureDbReady(db)
  })

  it('lists sessions and navigates on row click', async () => {
    const user = userEvent.setup()
    const db = createDb('test-history-view')
    await db.open()
    const s = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const ex = await db.exercises.toCollection().first()
    await sessionsRepo.addExercisesToSession(db, s.id!, [ex!.id!])
    const onOpenDate = vi.fn()

    render(
      <HistoryView db={db} asOfDate="2026-07-29" onOpenDate={onOpenDate} />,
    )

    expect(await screen.findByText(/近7日/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /2026-07-28/ }))
    expect(onOpenDate).toHaveBeenCalledWith('2026-07-28')
  })
})
```

- [x] **Step 2: Run test to verify it fails**

```bash
npm test -- src/views/HistoryView.test.tsx
```

Expected: FAIL — view missing.

- [x] **Step 3: Implement HistoryView + wire App**

```tsx
// In App.tsx history branch:
<HistoryView
  db={getDb()}
  asOfDate={todayYmd()}
  onOpenDate={(date) => {
    setSelectedDate(date)
    setView('today')
  }}
/>
```

Prefer passing `db` consistently from App after ready (store db in state once opened) to avoid singleton issues in tests — production may still use `getDb()`.

- [x] **Step 4: Run test**

```bash
npm test -- src/views/HistoryView.test.tsx
```

Expected: PASS

- [x] **Step 5: Commit**

```bash
git add src/views/HistoryView.tsx src/views/HistoryView.test.tsx src/components/history/StatsCards.tsx src/components/history/SessionHistoryList.tsx src/App.tsx
git commit -m "$(cat <<'EOF'
feat: add history stats view with date navigation

EOF
)"
```

---

### Task 15: Acceptance pass + persistence smoke

**Files:**
- Modify: only fixes discovered during acceptance (keep surgical)
- No new features

**Interfaces:**
- Consumes: full app
- Produces: verified acceptance checklist against spec

- [x] **Step 1: Run full automated suite**

```bash
npm test
npm run build
```

Expected: all PASS; production build succeeds.

- [x] **Step 2: Manual acceptance in `npm run dev`**

Verify against spec acceptance criteria:

1. First launch (clear site data) shows full seed library by category/group in 动作库
2. 从库添加 → complete / delete / note on 今日
3. 复制某天 + 保存/套用模板; 覆盖 and 追加 both work; overwrite asks confirm
4. Library category + exercise CRUD including cascade delete confirm
5. 历史 shows list + 7/30 stats; row opens that date in 今日 (editable)
6. Refresh page: data remains

Also verify empty today CTAs and IndexedDB error banner path only if easily injectable (optional).

- [x] **Step 3: Fix any bugs found with TDD** (failing test first, then fix, then commit per bug)

- [x] **Step 4: Final commit only if fixes landed**

```bash
git add -A
git status
# commit only if there are fix changes:
git commit -m "$(cat <<'EOF'
fix: address acceptance checklist gaps

EOF
)"
```

- [x] **Step 5: Stop — do not add out-of-scope features**

---

## Self-Review

**1. Spec coverage**

| Spec requirement | Task |
|------------------|------|
| Vite+React+TS+Dexie scaffold | 1–2 |
| Seed library on first launch (full catalog) | 3 |
| Category/Exercise CRUD + cascade delete | 4, 13 |
| Session + SessionItem snapshots, no dupes | 5 |
| Complete / delete / note / reorder | 5, 9, 12 |
| 从库添加 modal | 10 |
| 复制/模板 + 覆盖/追加 | 6, 11 |
| Layout A today header/list | 9 |
| 动作库 UI | 13 |
| 历史统计 + navigate to date | 7, 14 |
| Empty CTAs + confirms | 9, 11, 13 |
| IndexedDB error banner + disable mutations | 8 |
| Desktop sidebar shell | 8 |
| Persistence across refresh | 2–3, 15 |
| Non-goals excluded | Global Constraints |

**2. Placeholder scan:** none intentional; seed catalog fully inlined in Task 3.

**3. Type consistency:** `SessionItem.exerciseId: number | null`; template apply uses live `exerciseId`; repos take `TrainingDB` first arg; views accept optional/injected `db` for tests; modes `'overwrite' | 'append'`; views `今日训练` / `动作库` / `历史统计`.

---
