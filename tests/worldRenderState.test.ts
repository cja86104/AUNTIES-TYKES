/**
 * Tykes World T2.2: the render state the shaders read. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { packRenderState, RENDER_STATE_LENGTH } from '../src/world/renderState.ts'
import { seasonOn } from '../src/world/season.ts'
import { skyAt } from '../src/world/sky.ts'
import type { RenderState } from '../src/world/types.ts'

const now = { date: '2026-11-21', minutes: 600, weekday: 6 } as const
const state: RenderState = {
  sky: skyAt(now, seasonOn(now.date), 'open'),
  season: seasonOn(now.date),
  open: 'open',
  flags: { mailboxFlag: 1, backpack2: 1 },
}

void describe('packRenderState', () => {
  void it('has a fixed length that fills whole vec4s', () => {
    const packed = packRenderState(state)
    assert.equal(packed.length, RENDER_STATE_LENGTH)
    assert.equal(RENDER_STATE_LENGTH % 4, 0)
  })

  void it('is deterministic', () => {
    assert.deepStrictEqual(packRenderState(state), packRenderState(state))
  })

  void it('changing only the snow changes only its slot', () => {
    const a = packRenderState(state)
    const b = packRenderState({ ...state, season: { ...state.season, snow: 0.75 } })
    const changed = [...a.keys()].filter((i) => a[i] !== b[i])
    assert.equal(changed.length, 1)
    assert.equal(b[changed[0] ?? -1], 0.75)
  })

  void it('ignores flags it does not know and treats missing flags as 0', () => {
    const a = packRenderState(state)
    const b = packRenderState({ ...state, flags: { ...state.flags, somethingElse: 1 } })
    assert.deepStrictEqual(a, b)
    const none = packRenderState({ ...state, flags: {} })
    assert.notDeepStrictEqual(a, none)
    assert.equal(none.filter((v) => Number.isNaN(v)).length, 0)
  })

  void it('encodes the sign: open lit, early close half, otherwise off', () => {
    const slot = (open: RenderState['open']) => {
      const a = packRenderState({ ...state, open })
      const b = packRenderState({ ...state, open: 'closed' })
      return [...a.keys()].map((i) => (a[i] !== b[i] ? a[i] : undefined)).find((v) => v !== undefined) ?? 0
    }
    assert.equal(slot('open'), 1)
    assert.equal(slot('early_close'), 0.5)
    assert.equal(slot('after_hours'), 0)
  })
})
