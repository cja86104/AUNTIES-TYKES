/**
 * Tykes World T2.1: geometry builders and the merged scene buffer. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { beam, blob, box, cone, cylinder, ellipseShadow, gableRoof, merge, patch, STRIDE, TAG, type MeshPart } from '../src/world/geometry.ts'
import type { Rgb, Vec3 } from '../src/world/types.ts'

const vertex = (part: MeshPart, i: number): Vec3 => [part.positions[i * 3] ?? 0, part.positions[i * 3 + 1] ?? 0, part.positions[i * 3 + 2] ?? 0]
const normal = (part: MeshPart, i: number): Vec3 => [part.normals[i * 3] ?? 0, part.normals[i * 3 + 1] ?? 0, part.normals[i * 3 + 2] ?? 0]
const count = (part: MeshPart) => part.positions.length / 3

function wellFormed(part: MeshPart, label: string) {
  assert.equal(part.positions.length, part.normals.length, label)
  assert.equal(part.indices.length % 3, 0, label)
  for (const index of part.indices) assert.ok(index < count(part), `${label} index ${index}`)
  for (let i = 0; i < count(part); i += 1) {
    const [x, y, z] = normal(part, i)
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-4, `${label} normal ${i} not unit`)
  }
}

/** Every triangle's normal faces away from `inside`. */
function facesOut(part: MeshPart, inside: Vec3, label: string) {
  for (let i = 0; i < count(part); i += 1) {
    const p = vertex(part, i)
    const n = normal(part, i)
    const dot = (p[0] - inside[0]) * n[0] + (p[1] - inside[1]) * n[1] + (p[2] - inside[2]) * n[2]
    assert.ok(dot > 0, `${label} vertex ${i} normal points inward`)
  }
}

void describe('geometry', () => {
  void it('box: 24 vertices, 36 indices, normals outward', () => {
    const b = box([2, 1, 3], [1, 0.5, -2])
    assert.equal(count(b), 24)
    assert.equal(b.indices.length, 36)
    wellFormed(b, 'box')
    facesOut(b, [1, 0.5, -2], 'box')
  })

  void it('gableRoof: the apex is the highest vertex, normals outward', () => {
    const r = gableRoof(4, 3, 1.5, 0.3, [0, 2, 0])
    wellFormed(r, 'roof')
    let top = -Infinity
    for (let i = 0; i < count(r); i += 1) top = Math.max(top, vertex(r, i)[1])
    assert.ok(Math.abs(top - 3.5) < 1e-6)
    facesOut(r, [0, 2.4, 0], 'roof')
  })

  void it('cylinder: closed, normals outward', () => {
    const c = cylinder(0.3, 2, 7, [0, 0, 0])
    wellFormed(c, 'cylinder')
    facesOut(c, [0, 1, 0], 'cylinder')
  })

  void it('blob: deterministic per seed, within 1.15 × radius', () => {
    const a = blob(1.2, 2, 7, 0.8, [0, 3, 0])
    assert.deepStrictEqual(a, blob(1.2, 2, 7, 0.8, [0, 3, 0]))
    assert.notDeepStrictEqual(a.positions, blob(1.2, 2, 8, 0.8, [0, 3, 0]).positions)
    wellFormed(a, 'blob')
    for (let i = 0; i < count(a); i += 1) {
      const [x, y, z] = vertex(a, i)
      assert.ok(Math.hypot(x, y - 3, z) <= 1.2 * 1.15 + 1e-6)
    }
    facesOut(a, [0, 3, 0], 'blob')
  })

  void it('ellipseShadow: flat, facing up', () => {
    const s = ellipseShadow(2, 1, 0.01, [1, 0, 1])
    wellFormed(s, 'shadow')
    for (let i = 0; i < count(s); i += 1) {
      assert.ok(Math.abs(vertex(s, i)[1] - 0.01) < 1e-6)
      assert.deepStrictEqual(normal(s, i), [0, 1, 0])
    }
  })
})

void describe('merge', () => {
  const green: Rgb = [0.2, 0.6, 0.4]
  const parts = [
    { part: box([1, 1, 1], [0, 0.5, 0]), color: green, tag: TAG.solid, seed: 1 },
    { part: blob(1, 1, 3, 1, [0, 2, 0]), color: green, tag: TAG.canopy, seed: 2 },
  ]

  void it('packs every vertex at the stride with indices in range', () => {
    const m = merge(parts)
    assert.equal(STRIDE, 11)
    assert.equal(m.vertices.length, m.vertexCount * STRIDE)
    for (const index of m.indices) assert.ok(index < m.vertexCount)
    assert.equal(m.indices.length, parts.reduce((n, p) => n + p.part.indices.length, 0))
  })

  void it('is deterministic, with tag and variation in place', () => {
    const a = merge(parts)
    assert.deepStrictEqual(a, merge(parts))
    for (let i = 0; i < a.vertexCount; i += 1) {
      const variation = a.vertices[i * STRIDE + 10] ?? -1
      assert.ok(variation >= 0 && variation <= 1)
    }
    assert.equal(a.vertices[9], TAG.solid)
    assert.equal(a.vertices[(a.vertexCount - 1) * STRIDE + 9], TAG.canopy)
  })

  void it('gives the three corners of a triangle the same variation, so a triangle drops whole', () => {
    const m = merge([{ part: blob(1, 1, 3, 1, [0, 2, 0]), color: green, tag: TAG.canopy, seed: 2 }])
    for (let t = 0; t < m.indices.length; t += 3) {
      const v = [0, 1, 2].map((k) => m.vertices[(m.indices[t + k] ?? 0) * STRIDE + 10])
      assert.equal(v[0], v[1]); assert.equal(v[1], v[2])
    }
  })
})

void describe('beam and patch', () => {
  void it('beam: a closed prism between two points, normals outward', () => {
    const b = beam([0, 0, 0], [2, 1, 0.5], 0.2)
    wellFormed(b, 'beam')
    assert.equal(count(b), 24)
    facesOut(b, [1, 0.5, 0.25], 'beam')
  })

  void it('beam: a vertical beam works too', () => {
    const b = beam([1, 0, 1], [1, 3, 1], 0.3)
    wellFormed(b, 'vertical beam')
    facesOut(b, [1, 1.5, 1], 'vertical beam')
  })

  void it('patch: cols × rows separate quads over the four corners, facing outward', () => {
    const p = patch([[0, 0, 0], [4, 0, 0], [4, 0, -2], [0, 0, -2]], [0, 1, 0], 4, 2)
    wellFormed(p, 'patch')
    assert.equal(count(p), 4 * 2 * 4)
    assert.equal(p.indices.length, 4 * 2 * 6)
    for (let i = 0; i < count(p); i += 1) assert.deepStrictEqual(normal(p, i), [0, 1, 0])
  })
})

void describe('cone', () => {
  void it('stands on its base and comes to a point `height` above it', () => {
    const part = cone(2, 3, 8, [1, 0.5, -1])
    const ys: number[] = []
    for (let i = 1; i < part.positions.length; i += 3) ys.push(part.positions[i] ?? NaN)
    assert.ok(Math.abs(Math.min(...ys) - 0.5) < 1e-6)
    assert.ok(Math.abs(Math.max(...ys) - 3.5) < 1e-6)
    for (let i = 0; i < part.positions.length; i += 3) {
      const r = Math.hypot((part.positions[i] ?? 0) - 1, (part.positions[i + 2] ?? 0) + 1)
      assert.ok(r <= 2 + 1e-5)
    }
  })
})
