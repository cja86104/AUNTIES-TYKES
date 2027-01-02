/**
 * Swaps the Yard's built-in entrance for the one modelled in Blender
 * (blueprint Phase 1), and the other Blender layers after it. Art source: run
 * by the bake only (scripts/yardBake.ts). Pure: it takes the drawn scene as
 * buildYard made it and returns a new one, so the builder is
 * never edited; the carport siding receives its own offline lap-edge detail.
 */
import { merge, patch, STRIDE, TAG, type SceneBuffer } from '../geometry.ts'
import { PALETTE } from '../palette.ts'
import type { SceneSpec } from '../sceneSpec.ts'
import { YARD_LAYOUT } from '../scenes/yard.ts'
import type { Rgb, Vec3 } from '../types.ts'
import { removeTreeBlock, treeBindings } from './trees.ts'
import type { EntranceAsset } from './asset.ts'

/** The space round the front door that the Blender model fills (the built-in awning and ivy start a little behind the wall). */
export const CORNER = { min: [-1.9, -0.01, 3.2] as Vec3, max: [0.8, 2.7, 5.1] as Vec3 } as const

/** What the built-in entrance is painted with; the bushes and stepping stones beside it use none of these. */
const CORNER_COLORS: readonly Rgb[] = [
  PALETTE.sidewalk, PALETTE.doorway, PALETTE.door, PALETTE.window, PALETTE.trim, PALETTE.awningStripe, PALETTE.signBoard,
  PALETTE.ribbon, PALETTE.shutter, PALETTE.bulbWhite, PALETTE.mailbox, PALETTE.flag, PALETTE.ivy,
]

const key = (r: number, g: number, b: number): string => `${Math.fround(r)},${Math.fround(g)},${Math.fround(b)}`

/** Which vertices of the live scene belong to the built-in entrance: the corner's own parts, and the front's flat siding lines. */
export function entranceVertices(buffer: SceneBuffer): boolean[] {
  const corner = new Set(CORNER_COLORS.map((color) => key(...color)))
  const line = key(...PALETTE.sidingLine)
  const { vertices, vertexCount } = buffer
  const at = (i: number, k: number): number => vertices[i * STRIDE + k] ?? NaN
  return Array.from({ length: vertexCount }, (_, i) => {
    const color = key(at(i, 6), at(i, 7), at(i, 8))
    if (color === line) return at(i, 2) >= YARD_LAYOUT.front - 0.001
    return corner.has(color) && ([0, 1, 2] as const).every((k) => at(i, k) >= CORNER.min[k] && at(i, k) <= CORNER.max[k])
  })
}

function without(buffer: SceneBuffer, drop: readonly boolean[]): { vertices: number[]; indices: number[]; vertexCount: number } {
  const moved = new Int32Array(buffer.vertexCount).fill(-1)
  const indices: number[] = []
  const vertices: number[] = []
  let next = 0
  for (let t = 0; t < buffer.indices.length; t += 3) {
    const corners = [buffer.indices[t] ?? 0, buffer.indices[t + 1] ?? 0, buffer.indices[t + 2] ?? 0]
    // A whole triangle or nothing: a part that only reaches into the corner stays.
    if (corners.every((i) => drop[i] === true)) continue
    for (const i of corners) moved[i] = 0
  }
  for (let i = 0; i < buffer.vertexCount; i += 1) {
    if (moved[i] !== 0) continue
    moved[i] = next
    next += 1
    for (let k = 0; k < STRIDE; k += 1) vertices.push(buffer.vertices[i * STRIDE + k] ?? 0)
  }
  for (let t = 0; t < buffer.indices.length; t += 3) {
    const corners = [buffer.indices[t] ?? 0, buffer.indices[t + 1] ?? 0, buffer.indices[t + 2] ?? 0]
    if (corners.every((i) => drop[i] === true)) continue
    for (const i of corners) indices.push(moved[i] ?? 0)
  }
  return { vertices, indices, vertexCount: next }
}

/**
 * The exported side courses are present but their horizontal undersides are
 * edge-on from the walk. Give each interior joint a small downward-facing
 * bevel like the contact-shaded laps on the front. Derive the joints from
 * the actual architecture export, not from a second house layout.
 */
export function carportLapEdges(architecture: EntranceAsset): SceneBuffer {
  const wall = YARD_LAYOUT.carport.x0
  let start = 0
  const group = architecture.groups.find((entry) => {
    if (entry.name === 'Lap siding and corner boards') return true
    start += entry.vertices
    return false
  })
  if (!group) throw new Error('Architecture has no lap siding')
  const side: Vec3[] = []
  for (let i = start; i < start + group.vertices; i++) {
    const [x = NaN, y = NaN, z = NaN] = architecture.positions.subarray(i * 3, i * 3 + 3)
    const [nx = 0, ny = 0] = architecture.normals.subarray(i * 3, i * 3 + 3)
    if (x > wall && x < wall + 0.05 && nx > 0.9 && ny > 0.1) side.push([x, y, z])
  }
  if (side.length === 0) throw new Error('Architecture has no carport siding faces')
  const inner = Math.min(...side.map(p => p[0]))
  const outer = Math.max(...side.map(p => p[0]))
  const front = Math.max(...side.map(p => p[2]))
  const back = Math.min(...side.map(p => p[2]))
  const joints = [...new Set(side.filter(p => p[0] === outer).map(p => p[1]))].sort((a, b) => a - b)
  if (joints.length < 2 || outer <= inner || front <= back) throw new Error('Invalid carport siding profile')
  const shade: Rgb = [PALETTE.wall[0] * 0.78, PALETTE.wall[1] * 0.78, PALETTE.wall[2] * 0.78]
  return merge(joints.slice(1).map((y, i) => {
    const course = y - (joints[i] ?? y)
    const height = course * 0.19
    const foot = inner + (outer - inner) * 0.19 + 0.001
    const lip = outer + 0.001
    return {
      part: patch([[foot, y - height, back], [foot, y - height, front], [lip, y, front], [lip, y, back]],
        [height, foot - lip, 0], 1, 1),
      color: shade, tag: TAG.solid, seed: i + 1,
    }
  }))
}

function anchor(asset: EntranceAsset, name: string): Vec3 {
  const at = asset.anchors[name]
  if (at === undefined) throw new Error(`The entrance has no "${name}" anchor`)
  return at
}

/** The anchors the site already uses that the new entrance places itself. */
const SITE_ANCHORS = ['door', 'doorTopLeft', 'doorBottomRight', 'doorSign', 'mailbox', 'mailboxFlag'] as const

export function withEntrance(yard: SceneSpec, asset: EntranceAsset, architecture?: EntranceAsset, trees?: EntranceAsset, garden?: EntranceAsset, interior?: EntranceAsset): SceneSpec {
  if (yard.lettering === undefined) throw new Error('The yard has no lettering to hang on the door')
  const drop = entranceVertices(yard.buffer)
  if (interior) {
    // Replace the opaque bay core and glazing. Keep the original sash and trim.
    const { vertices, vertexCount } = yard.buffer
    for (let i = 0; i < vertexCount; i++) {
      const offset = i * STRIDE
      const tag = vertices[offset + 9]
      const corner = (axis: number, center: number, half: number) =>
        Math.abs(Math.abs((vertices[offset + axis] ?? NaN) - center) - half) < 0.001
      if (tag === TAG.window || tag === TAG.photo ||
          (corner(0, 3.2, 1.5) && corner(1, 1.7, 0.775) && corner(2, 3.775, 0.275))) drop[i] = true
    }
  }
  if (garden) {
    // The live hedge block ends where the tree block starts. Keep all other snow caps.
    const { vertices, vertexCount } = yard.buffer
    const painted = (i: number, color: Rgb) => color.every((v, k) => vertices[i * STRIDE + 6 + k] === Math.fround(v))
    let hedge = false
    for (let i = 0; i < vertexCount; i++) {
      if (painted(i, PALETTE.boxwood)) hedge = true
      if (hedge && painted(i, PALETTE.trunk)) hedge = false
      const stone = painted(i, PALETTE.stone) && (vertices[i * STRIDE + 2] ?? 0) > 4.7
      if (stone || painted(i, PALETTE.grassStripe) ||
          (hedge && (painted(i, PALETTE.boxwood) || vertices[i * STRIDE + 9] === TAG.snowCap))) drop[i] = true
    }
  }
  if (trees) removeTreeBlock(yard.buffer, drop)
  const kept = without(yard.buffer, drop)
  if (architecture) {
    const edges = carportLapEdges(architecture)
    for (const value of edges.vertices) kept.vertices.push(value)
    for (const index of edges.indices) kept.indices.push(kept.vertexCount + index)
    kept.vertexCount += edges.vertexCount
  }
  const layers = architecture ? [asset, architecture] : [asset]
  if (trees) layers.push(trees)
  if (garden) layers.push(garden)
  if (interior) layers.push(interior)
  const vertexCount = layers.reduce((n, layer) => n + layer.vertexCount, kept.vertexCount)
  if (vertexCount > 65535) throw new RangeError(`The scene has ${vertexCount} vertices; the limit is 65535`)
  const vertices = new Float32Array(vertexCount * STRIDE)
  vertices.set(kept.vertices)
  const indices = new Uint16Array(layers.reduce((n, layer) => n + layer.indices.length, kept.indices.length))
  indices.set(kept.indices)
  let base = kept.vertexCount
  let start = kept.indices.length
  for (const layer of layers) {
    for (let i = 0; i < layer.vertexCount; i += 1) {
      const o = (base + i) * STRIDE
      vertices.set(layer.positions.subarray(i * 3, i * 3 + 3), o)
      vertices.set(layer.normals.subarray(i * 3, i * 3 + 3), o + 3)
      vertices.set(layer.colors.subarray(i * 3, i * 3 + 3), o + 6)
      vertices[o + 9] = layer.tags[i] ?? TAG.solid
      vertices[o + 10] = layer.variations[i] ?? 0
    }
    layer.indices.forEach((index, i) => {
      indices[start + i] = base + index
    })
    base += layer.vertexCount
    start += layer.indices.length
  }
  return {
    ...yard,
    ...(trees ? treeBindings(yard.lights, trees) : {}),
    buffer: { vertices, indices, vertexCount },
    porchLight: anchor(asset, 'porchLight'),
    door: { hinge: anchor(asset, 'door.hinge') },
    lettering: { ...yard.lettering, doorSign: { ...yard.lettering.doorSign, center: anchor(asset, 'doorSign.center') } },
    anchors: { ...yard.anchors, ...Object.fromEntries(SITE_ANCHORS.map((name) => [name, anchor(asset, name)])) },
  }
}
