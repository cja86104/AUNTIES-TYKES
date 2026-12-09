/**
 * Tykes World T2.5: the calibration scene the engine gate uses. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { STRIDE, TAG } from '../src/world/geometry.ts'
import { transformPoint, viewProjectionFor } from '../src/world/matrix.ts'
import { calibrationScene } from '../src/world/scenes/calibration.ts'

void describe('calibration scene', () => {
  const spec = calibrationScene()

  void it('is deterministic and inside the 16-bit index limit', () => {
    assert.deepStrictEqual(spec, calibrationScene())
    assert.ok(spec.buffer.vertexCount < 65535)
  })

  void it('has canopy, snow cap, window and sign triangles for the shaders to act on', () => {
    const tags = new Set<number>()
    for (let i = 0; i < spec.buffer.vertexCount; i += 1) tags.add(spec.buffer.vertices[i * STRIDE + 9] ?? -1)
    for (const tag of [TAG.canopy, TAG.snowCap, TAG.window, TAG.sign, TAG.shadow]) assert.ok(tags.has(tag), `tag ${tag}`)
  })

  void it('frames its canopy and roof anchors on screen, on desktop and on a phone', () => {
    for (const aspect of [1440 / 360, 390 / 260]) {
      const vp = viewProjectionFor(spec.camera, aspect)
      for (const name of ['canopy', 'roof', 'door']) {
        const anchor = spec.anchors[name]
        assert.ok(anchor !== undefined, name)
        const c = transformPoint(vp, anchor)
        const [x, y] = [c[0] / c[3], c[1] / c[3]]
        assert.ok(c[3] > 0 && Math.abs(x) < 0.95 && Math.abs(y) < 0.95, `${name} off screen at aspect ${aspect}: ${x}, ${y}`)
      }
    }
  })
})
