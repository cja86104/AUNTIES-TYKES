/**
 * Tykes World T1.5: the palette, and the guards that keep every world file on
 * it and free of holiday imagery. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { colors } from '../src/lib/tokens.ts'
import { BASES, hexToRgb, mix, PALETTE, PALETTE_VALUES } from '../src/world/palette.ts'
import { BANNED_PATTERN } from './worldGuards.ts'

/** Every hex value in tokens.ts, flattened. */
function tokenHexes(): Set<string> {
  const out = new Set<string>()
  const walk = (value: unknown): void => {
    if (typeof value === 'string') out.add(value.toLowerCase())
    else if (typeof value === 'object' && value !== null) for (const inner of Object.values(value)) walk(inner)
  }
  walk(colors)
  return out
}

function worldFiles(dir = 'src/world'): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? worldFiles(path) : [path]
  })
}

void describe('palette', () => {
  void it('builds only from token colors and white', () => {
    const allowed = tokenHexes()
    for (const [name, hex] of Object.entries(BASES)) {
      assert.ok(name === 'white' ? hex === '#FFFFFF' : allowed.has(hex.toLowerCase()), `${name} ${hex} is not a token`)
    }
  })

  void it('reads hex and mixes linearly', () => {
    assert.deepStrictEqual(hexToRgb('#3F8570'), [63 / 255, 133 / 255, 112 / 255])
    assert.throws(() => hexToRgb('3F8570'), RangeError)
    const a = hexToRgb('#3F8570')
    const b = hexToRgb('#D98B9B')
    assert.deepStrictEqual(mix(a, b, 0), a)
    assert.deepStrictEqual(mix(a, b, 1), b)
    const half = mix([0, 0, 0], [1, 1, 1], 0.5)
    assert.deepStrictEqual(half, [0.5, 0.5, 0.5])
  })

  void it('names every world color, each within 0..1', () => {
    for (const key of ['grass', 'path', 'wall', 'roof', 'trunk', 'canopyGreen', 'canopyGold', 'canopyOrange', 'canopyRose', 'snow', 'window', 'door', 'sign'] as const) {
      assert.ok(key in PALETTE, key)
    }
    assert.deepStrictEqual(PALETTE.trunk, mix(hexToRgb(colors.sunny.ink), hexToRgb(colors.ink), 0.35))
    assert.equal(PALETTE_VALUES.length, Object.keys(PALETTE).length)
    for (const value of PALETTE_VALUES) for (const channel of value) assert.ok(channel >= 0 && channel <= 1)
    assert.ok(Object.isFrozen(PALETTE) && Object.isFrozen(BASES))
  })

  void it('keeps hex literals out of every world file but palette.ts', () => {
    const offenders = worldFiles()
      .filter((file) => /\.tsx?$/.test(file) && !file.endsWith('palette.ts'))
      .filter((file) => /#[0-9a-fA-F]{6}\b/.test(readFileSync(file, 'utf8')))
    assert.deepStrictEqual(offenders, [])
  })

  void it('keeps holiday, religious and national words out of every world file', () => {
    const offenders = worldFiles().filter((file) => BANNED_PATTERN.test(readFileSync(file, 'utf8')))
    assert.deepStrictEqual(offenders, [])
  })
})
