/**
 * Tykes World T3.5: cropping the porch photo like the landing's hero. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { coverUv } from '../src/world/decals.ts'

const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - (b[i] ?? NaN)) < 1e-9, `${a.join()} vs ${b.join()}`))

void describe('coverUv', () => {
  void it('shows the whole picture when the shapes match', () => {
    close(coverUv(1.5, 1.5), [1, 1, 0, 0])
  })

  void it('crops the sides of a wide picture, centred', () => {
    close(coverUv(2, 1), [0.5, 1, 0.25, 0])
  })

  void it('crops top and bottom of a tall picture, held a third of the way down like the hero', () => {
    const [sx, sy, ox, oy] = coverUv(0.5, 1)
    close([sx, sy, ox], [1, 0.5, 0])
    close([oy], [0.5 * 0.68])
  })

  void it('always stays inside the picture', () => {
    for (const image of [0.3, 0.75, 1, 1.32, 2.4]) {
      for (const frame of [0.5, 1, 1.32, 3]) {
        const [sx, sy, ox, oy] = coverUv(image, frame)
        assert.ok(ox >= 0 && oy >= 0 && ox + sx <= 1 + 1e-9 && oy + sy <= 1 + 1e-9)
      }
    }
  })
})
