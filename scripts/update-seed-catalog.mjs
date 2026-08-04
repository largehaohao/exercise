#!/usr/bin/env node
/**
 * Update src/db/seed-catalog.ts from scripts/.catalog-export.json
 * Run export-catalog-from-idb.mjs first.
 *
 * Usage: node scripts/update-seed-catalog.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const exportPath = join(root, 'scripts/.catalog-export.json')
const seedPath = join(root, 'src/db/seed-catalog.ts')

function tsString(value) {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function formatGroups(groups, groupOrder) {
  const lines = ['    groups: {']
  for (const label of groupOrder) {
    const names = groups[label]
    if (names.length <= 2) {
      lines.push(`      ${label}: [${names.map(tsString).join(', ')}],`)
    } else {
      lines.push(`      ${label}: [`)
      for (const name of names) {
        lines.push(`        ${tsString(name)},`)
      }
      lines.push('      ],')
    }
  }
  lines.push('    },')
  return lines
}

function formatSeedCatalog(catalog) {
  const lines = [
    'export type SeedCategory = {',
    '  name: string',
    '  emoji: string',
    '  groups: Record<string, string[]>',
    '}',
    '',
    'export const SEED_CATALOG: SeedCategory[] = [',
  ]

  for (const cat of catalog) {
    lines.push('  {')
    lines.push(`    name: ${tsString(cat.name)},`)
    lines.push(`    emoji: ${tsString(cat.emoji)},`)
    lines.push(...formatGroups(cat.groups, cat.groupOrder))
    lines.push('  },')
  }

  lines.push(']')
  lines.push('')
  return lines.join('\n')
}

const { catalog } = JSON.parse(readFileSync(exportPath, 'utf8'))
const content = formatSeedCatalog(catalog)
writeFileSync(seedPath, content)
const exerciseCount = catalog.reduce(
  (n, c) => n + Object.values(c.groups).reduce((m, arr) => m + arr.length, 0),
  0,
)
console.log(`Updated ${seedPath} (${catalog.length} categories, ${exerciseCount} exercises)`)
