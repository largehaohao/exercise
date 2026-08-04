#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tsPath = join(root, 'src/db/seed-catalog.ts')
const source = readFileSync(tsPath, 'utf8')
const match = source.match(/export const SEED_CATALOG[^=]*=\s*(\[[\s\S]*?\n\])\s*$/m)
const SEED_CATALOG = Function(`"use strict"; return (${match[1]})`)()

const store = process.argv[2]
if (!store) {
  console.error('Usage: node scripts/compare-catalog.mjs <path-to-default.store>')
  process.exit(1)
}

const query = `SELECT c.ZNAME as catName, c.ZEMOJI as emoji, c.ZSORTORDER as catOrder, e.ZNAME as exName, e.ZGROUPLABEL as groupLabel, e.ZSORTORDER as exOrder FROM ZEXERCISE e JOIN ZCATEGORY c ON e.ZCATEGORY = c.Z_PK ORDER BY c.ZSORTORDER, e.ZSORTORDER`
const raw = execSync(`sqlite3 -json "${store}" "${query}"`, { encoding: 'utf8' })
const rows = JSON.parse(raw)

const map = new Map()
for (const r of rows) {
  if (!map.has(r.catName)) {
    map.set(r.catName, { emoji: r.emoji, catOrder: r.catOrder, groups: {}, groupOrder: [] })
  }
  const cat = map.get(r.catName)
  if (!cat.groups[r.groupLabel]) {
    cat.groups[r.groupLabel] = []
    cat.groupOrder.push(r.groupLabel)
  }
  cat.groups[r.groupLabel].push(r.exName)
}

const fromDb = [...map.entries()]
  .sort((a, b) => a[1].catOrder - b[1].catOrder)
  .map(([name, v]) => ({
    name,
    emoji: v.emoji ?? '',
    groups: v.groups,
    groupOrder: v.groupOrder,
  }))

const fromSeed = SEED_CATALOG.map((c) => ({
  name: c.name,
  emoji: c.emoji,
  groups: c.groups,
  groupOrder: Object.keys(c.groups),
}))

const seedCount = fromSeed.reduce(
  (n, c) => n + Object.values(c.groups).reduce((m, a) => m + a.length, 0),
  0,
)
console.log(`seed exercises: ${seedCount}, db exercises: ${rows.length}`)

const diffs = []
if (fromSeed.length !== fromDb.length) {
  diffs.push(['category count', fromSeed.length, fromDb.length])
}
for (let i = 0; i < Math.max(fromSeed.length, fromDb.length); i++) {
  const s = fromSeed[i]
  const d = fromDb[i]
  if (!s) {
    diffs.push(['extra category in db', d.name])
    continue
  }
  if (!d) {
    diffs.push(['missing category in db', s.name])
    continue
  }
  if (s.name !== d.name) diffs.push(['category name', s.name, d.name])
  if (s.emoji !== d.emoji) diffs.push(['emoji', s.name, s.emoji, d.emoji])
  if (JSON.stringify(s.groupOrder) !== JSON.stringify(d.groupOrder)) {
    diffs.push(['groupOrder', s.name, s.groupOrder, d.groupOrder])
  }
  for (const g of new Set([...s.groupOrder, ...d.groupOrder])) {
    const sn = s.groups[g] ?? []
    const dn = d.groups[g] ?? []
    if (JSON.stringify(sn) !== JSON.stringify(dn)) {
      diffs.push(['group', s.name, g, sn, dn])
    }
  }
}

if (diffs.length === 0) {
  console.log('IDENTICAL')
} else {
  console.log('diffs:', JSON.stringify(diffs, null, 2))
}
