/** Blender trees occupy the existing tree block between the last hedge and first sign.
 * Keep the ground contact ellipse, all other bulbs and the public builder intact. */
import { STRIDE, TAG, type SceneBuffer } from '../geometry.ts'
import { PALETTE } from '../palette.ts'
import { PARTICLE_STRIDE } from '../particles.ts'
import { LightString } from '../stringLights.ts'
import { YARD_LAYOUT } from '../scenes/yard.ts'
import type { EntranceAsset } from './asset.ts'
import type { Rgb } from '../types.ts'

export function removeTreeBlock(buffer: SceneBuffer, drop: boolean[]): void {
  const { vertices, vertexCount } = buffer
  const painted = (i: number, color: Rgb) => color.every((v, k) => vertices[i * STRIDE + 6 + k] === Math.fround(v))
  let first = 0
  while (first < vertexCount && !painted(first, PALETTE.trunk)) first++
  let end = first
  while (end < vertexCount && !painted(end, PALETTE.signBoard)) {
    const tag = vertices[end * STRIDE + 9]
    if (tag !== TAG.shadow) {
      if (tag !== TAG.maple && tag !== TAG.canopy && tag !== TAG.snowCap &&
          !painted(end, PALETTE.trunk) && !painted(end, PALETTE.spruce)) {
        throw new Error('Unexpected geometry inside the yard tree block')
      }
      drop[end] = true
    }
    end++
  }
  if (first === end || end === vertexCount) throw new Error('Missing yard tree or sign boundary')
}

export function treeBindings(lights: Float32Array | undefined, trees: EntranceAsset) {
  if (!lights) throw new Error('The yard has no light strings')
  const bulbs = new LightString(405)
  const [x, , z] = YARD_LAYOUT.maple
  // The original strand starts on the trunk after the carport and ends
  // at the large gap back to the first boxwood.
  let start = -1
  let end = -1
  for (let i = 0; i < lights.length; i += PARTICLE_STRIDE) {
    const px = lights[i] ?? NaN
    const py = lights[i + 1] ?? NaN
    const pz = lights[i + 2] ?? NaN
    if (start < 0) {
      if (Math.hypot(px - x, py - 0.35, pz - z) < 0.3) start = i
    } else if (py < 1 && px > x + 2.8) {
      end = i
      break
    }
  }
  if (start < 0 || end < 0) throw new Error('Missing maple light strand')
  const points = Object.values(trees.anchors)
  if (!points.length) throw new Error('Missing Blender light anchors')
  for (const point of points) bulbs.bulb(point)
  const strand = bulbs.done()
  const next = new Float32Array(lights.length - (end - start) + strand.length)
  next.set(lights.subarray(0, start))
  next.set(strand, start)
  next.set(lights.subarray(end), start + strand.length)
  const min: [number, number, number] = [Infinity, 0, Infinity]
  const max: [number, number, number] = [-Infinity, 0, -Infinity]
  for (let i = 0; i < trees.vertexCount; i++) {
    if (trees.tags[i] !== TAG.maple) continue
    for (const k of [0, 1, 2] as const) {
      const v = trees.positions[i * 3 + k] ?? NaN
      if (k !== 1) min[k] = Math.min(min[k], v - 0.25)
      max[k] = Math.max(max[k], v + 0.25)
    }
  }
  if (!Number.isFinite(min[0])) throw new Error('Missing maple foliage')
  return { lights: next, leafBounds: { min, max } }
}
