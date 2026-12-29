/**
 * Bundle budgets, the pure half (Tykes World T0.1). `scripts/budget.ts` reads
 * the build and calls these; tests/budget.test.ts covers them. No runtime
 * imports, so Node's test runner can load this file directly.
 */

/** The entry script and stylesheet named in dist/index.html. */
export interface EntryFiles {
  script: string
  style: string
}

export interface Budget {
  name: string
  /** Gzipped kilobytes (1000 bytes, as Vite reports). */
  limitKb: number
  match: (file: string, entry: EntryFiles) => boolean
}

export interface SizeRow {
  name: string
  file: string
  kb: number
  limitKb: number
  ok: boolean
}

/** Strings that must never reach a production build: the dev-only world lab, and the Yard upgrade until it is released. */
export const FORBIDDEN_IN_DIST: readonly string[] = ['__world-lab', 'WORLD_LAB_HOOK', 'tykes-world-candidate']

/**
 * One row per file that a budget matches; the first matching budget wins and
 * a file no budget matches gets no row.
 */
export function evaluateBudgets(
  budgets: readonly Budget[],
  sizes: ReadonlyMap<string, number>,
  entry: EntryFiles,
): SizeRow[] {
  const rows: SizeRow[] = []
  for (const [file, kb] of sizes) {
    const budget = budgets.find((candidate) => candidate.match(file, entry))
    if (budget === undefined) continue
    rows.push({ name: budget.name, file, kb, limitKb: budget.limitKb, ok: kb <= budget.limitKb })
  }
  return rows
}

/** The files whose text contains any of `needles`. */
export function findForbidden(files: ReadonlyMap<string, string>, needles: readonly string[]): string[] {
  const hits: string[] = []
  for (const [file, text] of files) {
    if (needles.some((needle) => text.includes(needle))) hits.push(file)
  }
  return hits
}
