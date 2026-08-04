#!/usr/bin/env node
/**
 * Export exercise catalog from Chrome IndexedDB (local dev server origin).
 *
 * Copies the Chrome IndexedDB folder for localhost into a temp profile so
 * Puppeteer can read the same data you see in the browser.
 *
 * Usage:
 *   node scripts/export-catalog-from-idb.mjs [port]
 *   node scripts/export-catalog-from-idb.mjs 5174
 *
 * Prerequisites:
 *   - npm install --no-save puppeteer
 *   - Dev server running on the target port (npm run dev -- --port 5174)
 *   - Chrome profile at ~/Library/Application Support/Google/Chrome/Default
 */
import puppeteer from 'puppeteer'
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.argv[2] ?? '5174')
const url = `http://localhost:${port}/`
const outPath = join(root, 'scripts/.catalog-export.json')

const chromeProfile = join(
  homedir(),
  'Library/Application Support/Google/Chrome/Default',
)
const idbSource = join(
  chromeProfile,
  `IndexedDB/http_localhost_${port}.indexeddb.leveldb`,
)
const profileDir = join('/tmp', `dtm-chrome-export-${port}`)

if (!existsSync(idbSource)) {
  console.error(`IndexedDB not found: ${idbSource}`)
  console.error('Open the app in Chrome on this port first, or pass another port.')
  process.exit(1)
}

rmSync(profileDir, { recursive: true, force: true })
mkdirSync(join(profileDir, 'Default/IndexedDB'), { recursive: true })
cpSync(idbSource, join(profileDir, 'Default/IndexedDB/http_localhost_' + port + '.indexeddb.leveldb'), {
  recursive: true,
})

async function readIndexedDb(page) {
  return page.evaluate(async () => {
    const openDb = (name) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(name)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })

    const readStore = (db, storeName) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const store = tx.objectStore(storeName)
        const req = store.getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })

    const allNames = (await indexedDB.databases()).map((d) => d.name).filter(Boolean)
    const dailyNames = allNames.filter((n) => n.includes('daily-training'))
    const databases = {}

    for (const name of dailyNames) {
      const db = await openDb(name)
      const stores = {}
      for (const storeName of db.objectStoreNames) {
        stores[storeName] = await readStore(db, storeName)
      }
      databases[name] = stores
      db.close()
    }

    return { allNames, dailyNames, databases, origin: location.origin }
  })
}

export function buildCatalog(categories, exercises) {
  const sortedCategories = [...categories].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
  )

  return sortedCategories.map((cat) => {
    const catExercises = exercises
      .filter((e) => e.categoryId === cat.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)

    const groupOrder = []
    const groups = {}

    for (const ex of catExercises) {
      const label = ex.groupLabel || ''
      if (!groups[label]) {
        groups[label] = []
        groupOrder.push(label)
      }
      groups[label].push(ex.name)
    }

    return {
      name: cat.name,
      emoji: cat.emoji ?? '',
      groups,
      groupOrder,
    }
  })
}

const browser = await puppeteer.launch({
  headless: true,
  userDataDir: profileDir,
  args: ['--no-first-run', '--no-default-browser-check'],
})
const page = await browser.newPage()
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise((r) => setTimeout(r, 1500))

const { allNames, dailyNames, databases, origin } = await readIndexedDb(page)
await browser.close()

if (dailyNames.length === 0) {
  console.error('No daily-training IndexedDB on', origin)
  console.error('Available databases:', allNames)
  process.exit(1)
}

const dbName =
  dailyNames.find((n) => n === 'daily-training') ?? dailyNames[0]
const stores = databases[dbName]
const categories = stores.categories ?? []
const exercises = stores.exercises ?? []
const catalog = buildCatalog(categories, exercises)
const exerciseCount = catalog.reduce(
  (n, c) => n + Object.values(c.groups).reduce((m, arr) => m + arr.length, 0),
  0,
)

writeFileSync(
  outPath,
  JSON.stringify({ port, origin, dbName, catalog }, null, 2) + '\n',
)
console.log(
  `Exported from ${origin} (${dbName}): ${categories.length} categories, ${exerciseCount} exercises`,
)
console.log(`Wrote ${outPath}`)
