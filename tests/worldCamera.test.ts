/**
 * Tykes World T3.1: the yard camera. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { withParallax, YARD_KEYFRAMES, yardCamera } from '../src/world/camera.ts'

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0))

void describe('yardCamera', () => {
  void it('never jumps: under 0.05 units per 0.001 of progress', () => {
    let previous = yardCamera(0)
    for (let i = 1; i <= 1000; i += 1) {
      const current = yardCamera(i / 1000)
      assert.ok(distance(previous.eye, current.eye) <= 0.05, `eye jump at ${i / 1000}`)
      assert.ok(distance(previous.target, current.target) <= 0.05, `target jump at ${i / 1000}`)
      previous = current
    }
  })

  void it('clamps outside 0 to 1', () => {
    assert.deepStrictEqual(yardCamera(-3), yardCamera(0))
    assert.deepStrictEqual(yardCamera(7), yardCamera(1))
    assert.deepStrictEqual(yardCamera(Number.NaN), yardCamera(0))
  })

  void it('passes through each keyframe at its stop', () => {
    for (const key of YARD_KEYFRAMES) {
      const camera = yardCamera(key.at)
      assert.ok(distance(camera.eye, key.eye) < 1e-9, `eye at ${key.at}`)
      assert.ok(distance(camera.target, key.target) < 1e-9, `target at ${key.at}`)
    }
    assert.deepStrictEqual(YARD_KEYFRAMES.map((k) => k.at), [0, 0.6, 1])
  })
})

void describe('withParallax', () => {
  void it('moves the eye at most 0.4 and never the target', () => {
    const camera = yardCamera(0)
    for (const [px, py] of [[1, 1], [-1, 1], [1, -1], [5, -9], [0.3, 0.2]] as const) {
      const moved = withParallax(camera, px, py)
      assert.ok(distance(moved.eye, camera.eye) <= 0.4 + 1e-9)
      assert.deepStrictEqual(moved.target, camera.target)
    }
  })
})
