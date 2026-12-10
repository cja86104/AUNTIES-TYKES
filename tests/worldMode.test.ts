/**
 * Tykes World T1.6: whether the world shows. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { WORLD_DEFAULTS, WORLD_STORAGE_KEY } from '../src/world/config.ts'
import { plainToggleVisible, worldModeFrom } from '../src/world/worldMode.ts'

const base = { hydrated: true, flag: null, stored: null, side: 'landing', canRun: true } as const

void describe('worldModeFrom', () => {
  void it('shows nothing before the page has hydrated', () => {
    assert.equal(worldModeFrom({ ...base, hydrated: false, flag: '1' }), false)
  })

  void it('never shows on a device that cannot run it, whatever the flag says', () => {
    assert.equal(worldModeFrom({ ...base, canRun: false, flag: '1' }), false)
    assert.equal(worldModeFrom({ ...base, canRun: false, stored: '1' }), false)
  })

  void it('follows the ?world= flag first', () => {
    assert.equal(worldModeFrom({ ...base, flag: '0', stored: '1' }), false)
    assert.equal(worldModeFrom({ ...base, flag: '1', stored: '0' }), true)
  })

  void it('then the choice remembered for this visit', () => {
    assert.equal(worldModeFrom({ ...base, stored: '0' }), false)
    assert.equal(worldModeFrom({ ...base, stored: '1' }), true)
  })

  void it('then the side default, with only the public landing enabled', () => {
    for (const side of ['landing', 'admin', 'parent'] as const) {
      assert.equal(worldModeFrom({ ...base, side }), WORLD_DEFAULTS[side])
      assert.equal(WORLD_DEFAULTS[side], side === 'landing')
    }
    assert.deepStrictEqual(Object.keys(WORLD_DEFAULTS).sort(), ['admin', 'landing', 'parent'])
  })

  void it('ignores a flag or stored value that is neither 0 nor 1', () => {
    assert.equal(worldModeFrom({ ...base, flag: 'yes', stored: '1' }), true)
    assert.equal(worldModeFrom({ ...base, flag: null, stored: 'maybe' }), true)
  })

  void it('remembers the choice under one key', () => {
    assert.equal(WORLD_STORAGE_KEY, 'tykes:world')
  })
})

void describe('plainToggleVisible', () => {
  void it('never shows on a device that cannot run the world', () => {
    assert.equal(plainToggleVisible({ canRun: false, defaultOn: true, modeOn: true }), false)
  })
  void it('stays hidden while the world is off and not yet approved, so it is never advertised', () => {
    assert.equal(plainToggleVisible({ canRun: true, defaultOn: false, modeOn: false }), false)
  })
  void it('shows while the world is on for this visit', () => {
    assert.equal(plainToggleVisible({ canRun: true, defaultOn: false, modeOn: true }), true)
  })
  void it('shows once the side is approved, even after choosing plain', () => {
    assert.equal(plainToggleVisible({ canRun: true, defaultOn: true, modeOn: false }), true)
  })
})
