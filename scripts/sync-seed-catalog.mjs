#!/usr/bin/env node
/**
 * Sync SeedCatalog.json from Web seed-catalog.ts
 * Usage: node scripts/sync-seed-catalog.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tsPath = join(root, 'src/db/seed-catalog.ts')
const outPath = join(root, 'ios/DailyTrainingManager/Resources/SeedCatalog.json')

const source = readFileSync(tsPath, 'utf8')
const match = source.match(/export const SEED_CATALOG[^=]*=\s*(\[[\s\S]*?\n\])\s*$/m)
if (!match) {
  console.error('Could not parse SEED_CATALOG from seed-catalog.ts')
  process.exit(1)
}

// Strip TypeScript-only syntax for JSON eval via Function
const arrayLiteral = match[1]
  .replace(/,\s*(\}|\])/g, '$1') // trailing commas ok in JS

const catalog = Function(`"use strict"; return (${arrayLiteral})`)()
const withGroupOrder = catalog.map((cat) => ({
  ...cat,
  groupOrder: Object.keys(cat.groups),
}))
writeFileSync(outPath, JSON.stringify(withGroupOrder, null, 2) + '\n')
console.log(`Wrote ${outPath} (${catalog.length} categories)`)
