/**
 * Budget checker tests (Tykes World T0.1). Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { evaluateBudgets, findForbidden, FORBIDDEN_IN_DIST, type Budget, type EntryFiles } from '../scripts/budgetCheck.ts'

const entry: EntryFiles = { script: 'assets/index-abc.js', style: 'assets/index-abc.css' }
const tenKb: Budget = { name: 'entry script', limitKb: 10, match: (file, e) => file === e.script }

void describe('evaluateBudgets', () => {
  void it('marks a file under its limit ok and one over it not ok', () => {
    const under = evaluateBudgets([tenKb], new Map([[entry.script, 9.9]]), entry)
    assert.deepStrictEqual(under, [{ name: 'entry script', file: entry.script, kb: 9.9, limitKb: 10, ok: true }])
    const over = evaluateBudgets([tenKb], new Map([[entry.script, 10.1]]), entry)
    assert.equal(over[0]?.ok, false)
  })

  void it('gives no row for a file no budget matches', () => {
    assert.deepStrictEqual(evaluateBudgets([tenKb], new Map([['assets/other.js', 50]]), entry), [])
  })

  void it('lets the first matching budget win', () => {
    const anyJs: Budget = { name: 'any script', limitKb: 100, match: (file) => file.endsWith('.js') }
    const rows = evaluateBudgets([tenKb, anyJs], new Map([[entry.script, 20]]), entry)
    assert.equal(rows.length, 1)
    assert.equal(rows[0]?.name, 'entry script')
    assert.equal(rows[0]?.ok, false)
  })
})

void describe('findForbidden', () => {
  void it('names the files containing a forbidden string', () => {
    const files = new Map([
      ['assets/a.js', 'const route = "/__world-lab"'],
      ['assets/b.js', 'nothing to see'],
    ])
    assert.deepStrictEqual(findForbidden(files, FORBIDDEN_IN_DIST), ['assets/a.js'])
  })

  void it('returns nothing for clean text', () => {
    assert.deepStrictEqual(findForbidden(new Map([['assets/b.js', 'clean']]), FORBIDDEN_IN_DIST), [])
  })

  void it('forbids the lab route, the lab hook and the art the Yard is baked from', () => {
    assert.deepStrictEqual([...FORBIDDEN_IN_DIST], ['__world-lab', 'WORLD_LAB_HOOK', 'tykes-world-art-source'])
  })
})
