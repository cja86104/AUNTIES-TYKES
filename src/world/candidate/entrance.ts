/**
 * Swaps the Yard's built-in entrance for the one modelled in Blender
 * (blueprint Phase 1). CANDIDATE ONLY; see asset.ts. Pure: it takes the live
 * scene as buildYard made it and returns a new one, so the live builder is
 * never edited and everything outside the entrance stays exactly as it is.
 */
import { STRIDE, TAG, type SceneBuffer } from '../geometry.ts'
import { PALETTE } from '../palette.ts'
import type { SceneSpec } from '../sceneSpec.ts'
import { YARD_LAYOUT } from '../scenes/yard.ts'
import type { Rgb, Vec3 } from '../types.ts'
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

function anchor(asset: EntranceAsset, name: string): Vec3 {
  const at = asset.anchors[name]
  if (at === undefined) throw new Error(`The entrance has no "${name}" anchor`)
  return at
}

/** The anchors the site already uses that the new entrance places itself. */
const SITE_ANCHORS = ['door', 'doorTopLeft', 'doorBottomRight', 'doorSign', 'mailbox', 'mailboxFlag'] as const

export function withEntrance(yard: SceneSpec, asset: EntranceAsset): SceneSpec {
  if (yard.lettering === undefined) throw new Error('The yard has no lettering to hang on the door')
  const kept = without(yard.buffer, entranceVertices(yard.buffer))
  const vertexCount = kept.vertexCount + asset.vertexCount
  if (vertexCount > 65535) throw new RangeError(`The scene has ${vertexCount} vertices; the limit is 65535`)
  const vertices = new Float32Array(vertexCount * STRIDE)
  vertices.set(kept.vertices)
  for (let i = 0; i < asset.vertexCount; i += 1) {
    const o = (kept.vertexCount + i) * STRIDE
    vertices.set(asset.positions.subarray(i * 3, i * 3 + 3), o)
    vertices.set(asset.normals.subarray(i * 3, i * 3 + 3), o + 3)
    vertices.set(asset.colors.subarray(i * 3, i * 3 + 3), o + 6)
    vertices[o + 9] = asset.tags[i] ?? TAG.solid
    vertices[o + 10] = asset.variations[i] ?? 0
  }
  const indices = new Uint16Array(kept.indices.length + asset.indices.length)
  indices.set(kept.indices)
  asset.indices.forEach((index, i) => {
    indices[kept.indices.length + i] = kept.vertexCount + index
  })
  return {
    ...yard,
    buffer: { vertices, indices, vertexCount },
    porchLight: anchor(asset, 'porchLight'),
    door: { hinge: anchor(asset, 'door.hinge') },
    lettering: { ...yard.lettering, doorSign: { ...yard.lettering.doorSign, center: anchor(asset, 'doorSign.center') } },
    anchors: { ...yard.anchors, ...Object.fromEntries(SITE_ANCHORS.map((name) => [name, anchor(asset, name)])) },
  }
}
