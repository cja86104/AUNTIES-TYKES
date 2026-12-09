/**
 * Tykes World T2.3: what a device can run. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canRunWorld, tierFor, MAX_DPR } from '../src/world/capabilities.ts'

const desktop = { mobile: false, cores: 8, memoryGb: 16, maxTextureSize: 16384 }
const phone = { mobile: true, cores: 6, memoryGb: null, maxTextureSize: 16384 }

void describe('capabilities', () => {
  void it('runs only with WebGL2 and without reduced motion', () => {
    assert.equal(canRunWorld({ webgl2: true, reducedMotion: false }), true)
    assert.equal(canRunWorld({ webgl2: false, reducedMotion: false }), false)
    assert.equal(canRunWorld({ webgl2: true, reducedMotion: true }), false)
  })

  void it('picks a tier from the device', () => {
    assert.equal(tierFor(desktop), 'high')
    assert.equal(tierFor({ ...desktop, cores: 4 }), 'mid')
    assert.equal(tierFor(phone), 'mid')
    assert.equal(tierFor({ ...phone, cores: 4 }), 'low')
    assert.equal(tierFor({ ...phone, memoryGb: 2 }), 'low')
    assert.equal(tierFor({ ...desktop, maxTextureSize: 2048 }), 'low')
  })

  void it('caps the pixel ratio per tier', () => {
    assert.deepStrictEqual(MAX_DPR, { low: 1.5, mid: 2, high: 2 })
  })
})
