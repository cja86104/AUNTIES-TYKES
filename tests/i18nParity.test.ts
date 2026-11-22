/**
 * en, es and vi must carry exactly the same keys, so no language ever falls
 * back to showing a raw key. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

type Tree = { [key: string]: string | Tree }

function load(lang: string): Tree {
  return JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lang}.json`, import.meta.url), 'utf8')) as Tree
}

function keysOf(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : keysOf(value, `${prefix}${key}.`),
  )
}

/** The {{placeholders}} a string uses, sorted, so a translation cannot drop one. */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1] ?? '').sort()
}

function leaf(tree: Tree, path: string): string {
  let node: string | Tree = tree
  for (const part of path.split('.')) {
    if (typeof node === 'string') return ''
    node = node[part] ?? ''
  }
  return typeof node === 'string' ? node : ''
}

const en = load('en')
const enKeys = keysOf(en).sort()

void describe('i18n parity', () => {
  for (const lang of ['es', 'vi']) {
    const other = load(lang)
    void it(`${lang} has exactly the keys en has`, () => {
      const keys = keysOf(other).sort()
      assert.deepStrictEqual(
        enKeys.filter((k) => !keys.includes(k)),
        [],
        `missing from ${lang}`,
      )
      assert.deepStrictEqual(
        keys.filter((k) => !enKeys.includes(k)),
        [],
        `only in ${lang}`,
      )
    })
    void it(`${lang} uses the same {{placeholders}} as en`, () => {
      const mismatched = enKeys.filter((k) => placeholders(leaf(en, k)).join() !== placeholders(leaf(other, k)).join())
      assert.deepStrictEqual(mismatched, [])
    })
  }
})
