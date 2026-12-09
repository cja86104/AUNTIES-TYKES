/**
 * Tykes World T3.1: the Yard. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { restCamera } from '../src/world/camera.ts'
import { STRIDE, TAG } from '../src/world/geometry.ts'
import { transformPoint, viewProjectionFor } from '../src/world/matrix.ts'
import { PALETTE_VALUES } from '../src/world/palette.ts'
import { buildYard } from '../src/world/scenes/yard.ts'

const ANCHORS = ['door', 'mailbox', 'yardSign', 'doorSign', 'tree', 'porchWall', 'window', 'carport'] as const

void describe('buildYard', () => {
  const yard = buildYard(1)
  const { vertices, vertexCount } = yard.buffer
  const at = (i: number, k: number) => vertices[i * STRIDE + k] ?? NaN

  void it('has every anchor, and no assistant in the yard', () => {
    for (const name of ANCHORS) assert.ok(yard.anchors[name] !== undefined, name)
    assert.deepStrictEqual(yard.assistants, [])
  })

  void it('stays well inside the 16-bit index range', () => {
    assert.ok(vertexCount <= 40_000, `${vertexCount} vertices`)
  })

  void it('uses only palette colors', () => {
    const allowed = PALETTE_VALUES.map((c) => c.map((x) => Math.fround(x)).join(','))
    for (let i = 0; i < vertexCount; i += 1) {
      const color = [at(i, 6), at(i, 7), at(i, 8)].join(',')
      assert.ok(allowed.includes(color), `vertex ${i} color ${color}`)
    }
  })

  void it('has the parts the shaders act on', () => {
    const tags = new Set<number>()
    for (let i = 0; i < vertexCount; i += 1) tags.add(at(i, 9))
    for (const tag of [TAG.canopy, TAG.snowCap, TAG.window, TAG.board, TAG.doorSign, TAG.shadow, TAG.flag]) assert.ok(tags.has(tag), `tag ${tag}`)
  })

  void it('thins the canopy gradually: about half its triangles drop by mid-autumn', () => {
    let canopy = 0
    let low = 0
    for (let i = 0; i < vertexCount; i += 1) {
      if (at(i, 9) !== TAG.canopy) continue
      canopy += 1
      if (at(i, 10) < 0.5) low += 1
    }
    const share = low / canopy
    assert.ok(share >= 0.4 && share <= 0.6, `share ${share}`)
  })

  void it('is the same for the same seed', () => {
    assert.deepStrictEqual(buildYard(1), buildYard(1))
  })

  void it('frames every anchor from the resting window camera, phone to desktop', () => {
    for (const aspect of [390 / 420, 560 / 520, 1.6]) {
      const vp = viewProjectionFor(restCamera('yard', 'window'), aspect)
      for (const name of ANCHORS) {
        const anchor = yard.anchors[name]
        assert.ok(anchor !== undefined)
        const c = transformPoint(vp, anchor)
        const [x, y] = [c[0] / c[3], c[1] / c[3]]
        assert.ok(c[3] > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1, `${name} at aspect ${aspect}: ${x}, ${y}`)
      }
    }
  })
})
