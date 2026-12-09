/**
 * Tykes World T1.8: the world's own strings, under `world` in each language.
 * (tests/i18nParity.test.ts already checks every key and placeholder across
 * en, es and vi.) Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { BANNED_PATTERN } from './worldGuards.ts'

type Tree = { [key: string]: string | Tree }

const world = (lang: string): Tree => {
  const all = JSON.parse(readFileSync(`src/i18n/locales/${lang}.json`, 'utf8')) as Tree
  const section = all.world
  if (section === undefined || typeof section === 'string') throw new Error(`${lang} has no world section`)
  return section
}

const leaves = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[`${prefix}${key}`, value] as [string, string]] : leaves(value, `${prefix}${key}.`),
  )

void describe('world strings', () => {
  const en = leaves(world('en'))

  void it('has the keys the world needs', () => {
    const keys = en.map(([key]) => key)
    for (const key of ['plainView', 'plainViewHint', 'sceneLabel.yard', 'sceneLabel.office', 'sceneLabel.cubby', 'sign.open', 'sign.closed', 'sign.earlyClose', 'summary.yard', 'summary.office', 'summary.cubby', 'new']) {
      assert.ok(keys.includes(key), key)
    }
  })

  for (const lang of ['en', 'es', 'vi']) {
    void it(`${lang}: same keys as en, none empty, no holiday words`, () => {
      const entries = leaves(world(lang))
      assert.deepStrictEqual(entries.map(([key]) => key).sort(), en.map(([key]) => key).sort())
      for (const [key, value] of entries) {
        assert.ok(value.trim().length > 0, `${lang} ${key} is empty`)
        assert.ok(!BANNED_PATTERN.test(value), `${lang} ${key}: ${value}`)
      }
    })
  }
})
