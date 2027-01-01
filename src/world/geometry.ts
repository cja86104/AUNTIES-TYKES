/**
 * Low-poly geometry builders and the merged scene buffer (Tykes World T2.1).
 * Everything is flat-shaded: each face carries its own normal. Pure and
 * deterministic: the same arguments always give the same arrays.
 */
import type { Rgb, Vec3 } from './types.ts'

export interface MeshPart {
  positions: Float32Array
  normals: Float32Array
  indices: Uint16Array
}

/**
 * Per-vertex tags the shaders act on. A backpack's hook number rides in the
 * tenths: hook 2 is `TAG.backpack + 0.2`.
 */
export const TAG = { solid: 0, canopy: 1, snowCap: 2, window: 3, sign: 4, shadow: 5, backpack: 6, papers: 7, flag: 8, lamp: 9, photo: 10, door: 11, maple: 12, lawnSnow: 13, roofSnow: 14, board: 15, doorSign: 16, builderSign: 17, porchGlass: 18,
  /** Metal that stays put: the lantern, the mailbox, the awning. */
  metal: 19,
  /** Metal that swings with the front door: the lockset and hinges. */
  doorMetal: 20,
  mapleWood: 21, lawn: 22, mulch: 23, paver: 24, hedge: 25, pebble: 26, blade: 27, stalk: 28, seedHead: 29,
  spring: 30, summer: 31, autumn: 32, litter: 33,
  /** Behind the windows, and behind the front door. */
  room: 34, entry: 35 } as const

/** Floats per vertex: position 3, normal 3, color 3, tag 1, variation 1. */
export const STRIDE = 11

export interface SceneBuffer {
  vertices: Float32Array
  indices: Uint16Array
  vertexCount: number
}

/* ------------------------------- building -------------------------------- */

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
function normalize(a: Vec3): Vec3 {
  const length = Math.hypot(a[0], a[1], a[2])
  return length === 0 ? [0, 1, 0] : [a[0] / length, a[1] / length, a[2] / length]
}

/** Collects flat faces; each face gets its own vertices and is wound to face its normal. */
class Builder {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly indices: number[] = []

  private vertex(p: Vec3, n: Vec3): number {
    this.positions.push(p[0], p[1], p[2])
    this.normals.push(n[0], n[1], n[2])
    return this.positions.length / 3 - 1
  }

  /** A flat polygon (convex, corners in order) facing `outward`. */
  face(corners: readonly Vec3[], outward: Vec3): void {
    const [a, b, c] = corners
    if (a === undefined || b === undefined || c === undefined) return
    const n = normalize(outward)
    const ordered = dot(cross(sub(b, a), sub(c, a)), n) >= 0 ? corners : [...corners].reverse()
    const ids = ordered.map((corner) => this.vertex(corner, n))
    const first = ids[0] ?? 0
    for (let i = 1; i + 1 < ids.length; i += 1) this.indices.push(first, ids[i] ?? 0, ids[i + 1] ?? 0)
  }

  done(): MeshPart {
    if (this.positions.length / 3 > 65535) throw new RangeError('A mesh part has more than 65535 vertices')
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      indices: new Uint16Array(this.indices),
    }
  }
}

/** An axis-aligned box of `size`, centered on `center`. */
export function box(size: Vec3, center: Vec3): MeshPart {
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2]
  const at = (x: number, y: number, z: number): Vec3 => [center[0] + x * hx, center[1] + y * hy, center[2] + z * hz]
  const b = new Builder()
  b.face([at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), at(1, -1, 1)], [1, 0, 0])
  b.face([at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1)], [-1, 0, 0])
  b.face([at(-1, 1, -1), at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1)], [0, 1, 0])
  b.face([at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1)], [0, -1, 0])
  b.face([at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)], [0, 0, 1])
  b.face([at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), at(1, -1, -1)], [0, 0, -1])
  return b.done()
}

/**
 * A gable roof: two slopes meeting at a ridge along x, `rise` above the eaves,
 * with the slopes running past the walls by `overhang`. `center` is the middle
 * of the eaves, at wall-top height.
 */
export function gableRoof(width: number, depth: number, rise: number, overhang: number, center: Vec3): MeshPart {
  const wx = width / 2 + overhang
  const wz = depth / 2 + overhang
  const gx = width / 2
  const gz = depth / 2
  const at = (x: number, y: number, z: number): Vec3 => add(center, [x, y, z])
  const b = new Builder()
  b.face([at(-wx, 0, wz), at(wx, 0, wz), at(wx, rise, 0), at(-wx, rise, 0)], [0, wz, rise])
  b.face([at(-wx, 0, -wz), at(-wx, rise, 0), at(wx, rise, 0), at(wx, 0, -wz)], [0, wz, -rise])
  b.face([at(gx, 0, -gz), at(gx, 0, gz), at(gx, rise, 0)], [1, 0, 0])
  b.face([at(-gx, 0, -gz), at(-gx, rise, 0), at(-gx, 0, gz)], [-1, 0, 0])
  return b.done()
}

/** A closed faceted cylinder standing on `center` (its base), `height` tall. */
export function cylinder(radius: number, height: number, segments: number, center: Vec3): MeshPart {
  const b = new Builder()
  const ring = (y: number): Vec3[] =>
    Array.from({ length: segments }, (_, i) => {
      const angle = (i / segments) * Math.PI * 2
      return add(center, [Math.cos(angle) * radius, y, Math.sin(angle) * radius])
    })
  const bottom = ring(0)
  const top = ring(height)
  for (let i = 0; i < segments; i += 1) {
    const j = (i + 1) % segments
    const mid = ((i + 0.5) / segments) * Math.PI * 2
    const corners = [bottom[i], bottom[j], top[j], top[i]].filter((corner): corner is Vec3 => corner !== undefined)
    b.face(corners, [Math.cos(mid), 0, Math.sin(mid)])
  }
  b.face(top, [0, 1, 0])
  b.face(bottom, [0, -1, 0])
  return b.done()
}

/** A faceted cone standing on `center` (its base), `height` tall: spruce tiers. */
export function cone(radius: number, height: number, segments: number, center: Vec3): MeshPart {
  const b = new Builder()
  const tip = add(center, [0, height, 0])
  const ring: Vec3[] = Array.from({ length: segments }, (_, i) => {
    const angle = (i / segments) * Math.PI * 2
    return add(center, [Math.cos(angle) * radius, 0, Math.sin(angle) * radius])
  })
  const slope = radius / height
  for (let i = 0; i < segments; i += 1) {
    const j = (i + 1) % segments
    const mid = ((i + 0.5) / segments) * Math.PI * 2
    const [a, c] = [ring[i], ring[j]]
    if (a === undefined || c === undefined) continue
    b.face([a, c, tip], [Math.cos(mid), slope, Math.sin(mid)])
  }
  b.face(ring, [0, -1, 0])
  return b.done()
}

/** Small seeded PRNG (mulberry32): the same seed always gives the same sequence. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ICO_T = (1 + Math.sqrt(5)) / 2
const ICO_VERTICES: Vec3[] = [
  [-1, ICO_T, 0], [1, ICO_T, 0], [-1, -ICO_T, 0], [1, -ICO_T, 0],
  [0, -1, ICO_T], [0, 1, ICO_T], [0, -1, -ICO_T], [0, 1, -ICO_T],
  [ICO_T, 0, -1], [ICO_T, 0, 1], [-ICO_T, 0, -1], [-ICO_T, 0, 1],
]
const ICO_FACES: [number, number, number][] = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
]

/**
 * A low-poly rounded lump: an icosahedron subdivided `detail` times (0 to 3),
 * each corner pushed in or out by up to 10 % (by `seed`), then flattened in y
 * by `squash` (0 to 1). Used for the canopy, bushes and snow caps.
 */
export function blob(radius: number, detail: number, seed: number, squash: number, center: Vec3): MeshPart {
  const points: Vec3[] = ICO_VERTICES.map(normalize)
  let faces = ICO_FACES
  for (let level = 0; level < Math.max(0, Math.min(3, Math.floor(detail))); level += 1) {
    const midpoints = new Map<string, number>()
    const middle = (a: number, b: number): number => {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      const known = midpoints.get(key)
      if (known !== undefined) return known
      const pa = points[a] ?? [0, 1, 0]
      const pb = points[b] ?? [0, 1, 0]
      points.push(normalize([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2]))
      midpoints.set(key, points.length - 1)
      return points.length - 1
    }
    faces = faces.flatMap(([a, b, c]) => {
      const ab = middle(a, b)
      const bc = middle(b, c)
      const ca = middle(c, a)
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]] as [number, number, number][]
    })
  }

  const random = seeded(seed)
  const placed: Vec3[] = points.map((p) => {
    const r = radius * (0.9 + random() * 0.2)
    return [center[0] + p[0] * r, center[1] + p[1] * r * squash, center[2] + p[2] * r]
  })

  const b = new Builder()
  for (const [ia, ib, ic] of faces) {
    const a = placed[ia]
    const bb = placed[ib]
    const c = placed[ic]
    if (a === undefined || bb === undefined || c === undefined) continue
    const centroid: Vec3 = [(a[0] + bb[0] + c[0]) / 3, (a[1] + bb[1] + c[1]) / 3, (a[2] + bb[2] + c[2]) / 3]
    let n = normalize(cross(sub(bb, a), sub(c, a)))
    if (dot(n, sub(centroid, center)) < 0) n = [-n[0], -n[1], -n[2]]
    b.face([a, bb, c], n)
  }
  return b.done()
}

/**
 * A square prism of side `thickness` from `from` to `to`: branches, ropes,
 * rails, posts at an angle.
 */
export function beam(from: Vec3, to: Vec3, thickness: number): MeshPart {
  const axis = normalize(sub(to, from))
  const helper: Vec3 = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
  const u = normalize(cross(axis, helper))
  const v = cross(axis, u)
  const h = thickness / 2
  const corner = (end: Vec3, su: number, sv: number): Vec3 => [
    end[0] + (u[0] * su + v[0] * sv) * h,
    end[1] + (u[1] * su + v[1] * sv) * h,
    end[2] + (u[2] * su + v[2] * sv) * h,
  ]
  const signs: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]]
  const a = signs.map(([su, sv]) => corner(from, su, sv))
  const b = signs.map(([su, sv]) => corner(to, su, sv))
  const out = new Builder()
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4
    const [si, sj] = [signs[i] ?? [1, 1], signs[j] ?? [1, 1]]
    const mu = (si[0] + sj[0]) / 2
    const mv = (si[1] + sj[1]) / 2
    const outward: Vec3 = [u[0] * mu + v[0] * mv, u[1] * mu + v[1] * mv, u[2] * mu + v[2] * mv]
    const corners = [a[i], a[j], b[j], b[i]].filter((c): c is Vec3 => c !== undefined)
    out.face(corners, outward)
  }
  out.face(b, axis)
  out.face(a, [-axis[0], -axis[1], -axis[2]])
  return out.done()
}

/**
 * A flat slab with rounded corners, its broad face toward +z: a plaque or a
 * hanging sign. `radius` rounds each corner with `segments` steps.
 */
export function plaque(width: number, height: number, radius: number, depth: number, segments: number, center: Vec3): MeshPart {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  const steps = Math.max(1, Math.floor(segments))
  const outline: [number, number][] = []
  const corners: [number, number, number][] = [
    [width / 2 - r, height / 2 - r, 0],
    [-width / 2 + r, height / 2 - r, Math.PI / 2],
    [-width / 2 + r, -height / 2 + r, Math.PI],
    [width / 2 - r, -height / 2 + r, (Math.PI * 3) / 2],
  ]
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= steps; i += 1) {
      const a = start + (i / steps) * (Math.PI / 2)
      outline.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
  }
  const half = depth / 2
  const at = ([x, y]: [number, number], z: number): Vec3 => [center[0] + x, center[1] + y, center[2] + z]
  const b = new Builder()
  b.face(outline.map((p) => at(p, half)), [0, 0, 1])
  b.face(outline.map((p) => at(p, -half)), [0, 0, -1])
  for (let i = 0; i < outline.length; i += 1) {
    const p = outline[i]
    const q = outline[(i + 1) % outline.length]
    if (p === undefined || q === undefined) continue
    const mid: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
    b.face([at(p, half), at(q, half), at(q, -half), at(p, -half)], [mid[0], mid[1], 0])
  }
  return b.done()
}

/**
 * Turns a part about the vertical line through `pivot` by `angle` radians:
 * at `turn` = 0 a face toward +z stays toward +z; a positive angle swings it
 * toward +x. Positions and normals turn together.
 */
export function turnY(part: MeshPart, angle: number, pivot: Vec3): MeshPart {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const positions = new Float32Array(part.positions.length)
  const normals = new Float32Array(part.normals.length)
  for (let i = 0; i < part.positions.length; i += 3) {
    const x = (part.positions[i] ?? 0) - pivot[0]
    const z = (part.positions[i + 2] ?? 0) - pivot[2]
    positions[i] = pivot[0] + x * c + z * s
    positions[i + 1] = part.positions[i + 1] ?? 0
    positions[i + 2] = pivot[2] - x * s + z * c
    const nx = part.normals[i] ?? 0
    const nz = part.normals[i + 2] ?? 0
    normals[i] = nx * c + nz * s
    normals[i + 1] = part.normals[i + 1] ?? 0
    normals[i + 2] = -nx * s + nz * c
  }
  return { positions, normals, indices: part.indices }
}

/**
 * A four-cornered surface cut into cols × rows separate quads, each with its
 * own vertices, so a snow layer drawn with it settles and melts a little at a
 * time rather than in a few large pieces. Corners go round the edge in order.
 */
export function patch(corners: readonly [Vec3, Vec3, Vec3, Vec3], outward: Vec3, cols: number, rows: number): MeshPart {
  const [p00, p10, p11, p01] = corners
  const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  const at = (s: number, t: number): Vec3 => lerp(lerp(p00, p10, s), lerp(p01, p11, s), t)
  const out = new Builder()
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const s0 = c / cols
      const s1 = (c + 1) / cols
      const t0 = r / rows
      const t1 = (r + 1) / rows
      out.face([at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)], outward)
    }
  }
  return out.done()
}

/** A flat ellipse at height `y`, facing up: a soft blob shadow on the ground. */
export function ellipseShadow(rx: number, rz: number, y: number, center: Vec3): MeshPart {
  const segments = 16
  const corners: Vec3[] = Array.from({ length: segments }, (_, i) => {
    const angle = (i / segments) * Math.PI * 2
    return [center[0] + Math.cos(angle) * rx, y, center[2] + Math.sin(angle) * rz]
  })
  const b = new Builder()
  b.face(corners, [0, 1, 0])
  return b.done()
}

/* -------------------------------- merging -------------------------------- */

/**
 * One interleaved buffer for the whole scene, drawn in one call. `variation`
 * (0 to 1, from each part's seed) is the same for all three corners of a
 * triangle on flat parts, so the shaders thin a canopy or a snow cap a whole
 * triangle at a time.
 */
export function merge(parts: ReadonlyArray<{ part: MeshPart; color: Rgb; tag: number; seed: number }>): SceneBuffer {
  const vertexCount = parts.reduce((n, { part }) => n + part.positions.length / 3, 0)
  if (vertexCount > 65535) throw new RangeError(`The scene has ${vertexCount} vertices; the limit is 65535`)
  const indexCount = parts.reduce((n, { part }) => n + part.indices.length, 0)
  const vertices = new Float32Array(vertexCount * STRIDE)
  const indices = new Uint16Array(indexCount)

  let base = 0
  let at = 0
  for (const { part, color, tag, seed } of parts) {
    const count = part.positions.length / 3
    const variation = new Float32Array(count).fill(-1)
    const random = seeded(seed)
    for (let t = 0; t < part.indices.length; t += 3) {
      const value = random()
      for (let k = 0; k < 3; k += 1) {
        const index = part.indices[t + k] ?? 0
        if ((variation[index] ?? 0) < 0) variation[index] = value
      }
    }
    for (let i = 0; i < count; i += 1) {
      const o = (base + i) * STRIDE
      vertices[o] = part.positions[i * 3] ?? 0
      vertices[o + 1] = part.positions[i * 3 + 1] ?? 0
      vertices[o + 2] = part.positions[i * 3 + 2] ?? 0
      vertices[o + 3] = part.normals[i * 3] ?? 0
      vertices[o + 4] = part.normals[i * 3 + 1] ?? 0
      vertices[o + 5] = part.normals[i * 3 + 2] ?? 0
      vertices[o + 6] = color[0]
      vertices[o + 7] = color[1]
      vertices[o + 8] = color[2]
      vertices[o + 9] = tag
      vertices[o + 10] = Math.max(0, variation[i] ?? 0)
    }
    for (const index of part.indices) indices[at++] = base + index
    base += count
  }
  return { vertices, indices, vertexCount }
}
