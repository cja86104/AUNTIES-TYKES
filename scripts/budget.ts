/**
 * Bundle budget check (Tykes World T0.1). Run after a build:
 *
 *   npm run build && npm run budget
 *
 * Gzips every script and stylesheet in dist/assets, prints one line per file a
 * budget covers, and exits 1 if any is over its limit or if a production file
 * contains a dev-only string (the world lab). Limits are set from the row-zero
 * measurement recorded in docs/WORLD-NUMBERS.md.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { evaluateBudgets, findForbidden, FORBIDDEN_IN_DIST, type Budget, type EntryFiles } from './budgetCheck.ts'

const DIST = 'dist'

/**
 * Row zero, 2026-12-04 (docs/WORLD-NUMBERS.md): entry script 99.2 kB, entry
 * CSS 10.4 kB, largest other chunk 58.8 kB (vendor-supabase). The entry script
 * may grow by 1.5 kB at most (spec §7); the rest by 5 % rounded up to 0.1 kB.
 * The world's own chunk gets its budget after the T2 measurement.
 */
const BUDGETS: readonly Budget[] = [
  { name: 'entry script', limitKb: 100.7, match: (file, entry) => file === entry.script },
  { name: 'entry css', limitKb: 11.0, match: (file, entry) => file === entry.style },
  // 16.6 kB at T3.3; 17.8 kB at T3.5 (porch photo, sign lettering; the lab's
  // debug code made development-only). Limit = 17.8 plus 5 %. Plan T2.5:
  // raises under 30 kB are recorded here, over 30 kB need Chris's approval.
  { name: 'world chunk', limitKb: 18.7, match: (file) => /^assets\/WorldHost-[^/]+\.js$/.test(file) },
  { name: 'other script chunk', limitKb: 61.8, match: (file) => file.endsWith('.js') },
]

function entryFiles(): EntryFiles {
  const html = readFileSync(join(DIST, 'index.html'), 'utf8')
  const script = /<script[^>]+src="\/(assets\/[^"]+\.js)"/.exec(html)?.[1]
  const style = /<link[^>]+href="\/(assets\/[^"]+\.css)"/.exec(html)?.[1]
  if (script === undefined || style === undefined) {
    throw new Error('Could not find the entry script and stylesheet in dist/index.html. Run npm run build first.')
  }
  return { script, style }
}

const entry = entryFiles()
const sizes = new Map<string, number>()
const texts = new Map<string, string>()
for (const name of readdirSync(join(DIST, 'assets'))) {
  if (!name.endsWith('.js') && !name.endsWith('.css')) continue
  const file = `assets/${name}`
  const text = readFileSync(join(DIST, file), 'utf8')
  sizes.set(file, Math.round(gzipSync(text).length / 100) / 10)
  texts.set(file, text)
}

const rows = evaluateBudgets(BUDGETS, sizes, entry).sort((a, b) => b.kb - a.kb)
for (const row of rows) {
  const limit = Number.isFinite(row.limitKb) ? `${row.limitKb} kB` : 'no limit yet'
  console.log(`${row.ok ? 'ok  ' : 'OVER'}  ${row.kb.toFixed(1).padStart(7)} kB  ${row.name.padEnd(20)} ${row.file}  (${limit})`)
}
const forbidden = findForbidden(texts, FORBIDDEN_IN_DIST)
for (const file of forbidden) console.log(`FORBIDDEN  ${file} contains a dev-only world lab string`)

if (rows.some((row) => !row.ok) || forbidden.length > 0) process.exit(1)
