/**
 * Reads yard.bin: the finished Yard, drawn and modelled parts together, as
 * scripts/bake-yard.ts packs it. Pure: bytes in, the scene out.
 *
 * The file is gzipped whatever the host does (many hosts only compress types
 * they know), and is a header (JSON) and then plain columns:
 *   each layer: x, y, z · normal · color · tag · shade · variation
 *   every triangle, as the gap below the highest corner used so far
 *   the string-light bulbs
 * A modelled layer stores 16-bit positions inside its own box, each as the
 * step from the one before, low bytes then high bytes. A drawn layer stores
 * its floats as they are. Both come back exactly as they went in.
 */
import { STRIDE } from './geometry.ts'
import { PARTICLE_STRIDE } from './particles.ts'
import type { Lettering, SceneSpec } from './sceneSpec.ts'
import type { Rgb, Vec3 } from './types.ts'

export const YARD_MAGIC = 'YARD'
export const YARD_VERSION = 1

export interface LayerHeader {
  vertices: number
  palette: readonly Rgb[]
  tags: readonly number[]
  /** The shade byte that means no shade. */
  shadeOne: number
  /** The box a modelled layer's positions are measured in; a drawn layer has none. */
  box?: readonly [Vec3, Vec3]
}

/** Everything about the scene that is not a vertex. The cameras belong to the code. */
export type YardBindings = Omit<SceneSpec, 'buffer' | 'lights' | 'camera' | 'cameraAt' | 'lettering'> & { lettering: Lettering }

export interface YardHeader {
  layers: readonly LayerHeader[]
  indices: number
  bulbs: number
  scene: YardBindings
}

const fail = (reason: string): never => {
  throw new Error(`yard.bin: ${reason}`)
}

export function decodeYard(data: ArrayBuffer): YardBindings & Pick<SceneSpec, 'buffer' | 'lights'> {
  const bytes = new Uint8Array(data)
  const view = new DataView(data)
  if (bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 4)) !== YARD_MAGIC) return fail('not a yard')
  if (view.getUint32(4, true) !== YARD_VERSION) return fail('another version')
  let at = 12 + view.getUint32(8, true)
  if (at > bytes.length) return fail('cut short')
  // Written by scripts/bake-yard.ts from typed values; the sizes below are checked against it.
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, at))) as YardHeader

  const size = header.layers.reduce((n, { vertices, box }) => n + vertices * (box ? 13 : 31), header.indices * 2 + header.bulbs * PARTICLE_STRIDE * 4)
  if (bytes.length !== at + size) return fail('cut short')

  /** Steps through `n` 16-bit numbers stored as a run of low bytes and a run of high bytes. */
  const words = (n: number): ((i: number) => number) => {
    const from = at
    at += n * 2
    return (i) => (bytes[from + i] ?? 0) | ((bytes[from + n + i] ?? 0) << 8)
  }
  const floats = (n: number): Float32Array => {
    at += n * 4
    return new Float32Array(data.slice(at - n * 4, at))
  }

  const vertexCount = header.layers.reduce((n, layer) => n + layer.vertices, 0)
  const vertices = new Float32Array(vertexCount * STRIDE)
  let first = 0
  for (const { vertices: n, palette, tags, shadeOne, box } of header.layers) {
    const put = (i: number, k: number, value: number): void => {
      vertices[(first + i) * STRIDE + k] = value
    }
    for (const k of [0, 1, 2] as const) {
      if (box) {
        const word = words(n)
        const [min, max] = box
        for (let i = 0, unit = 0; i < n; i += 1) {
          unit = (unit + word(i)) & 0xffff
          // In two roundings, as the art tools do it, so the numbers match to the last bit.
          put(i, k, min[k] + ((unit ^ 0x8000) - 1) / 65534 * (max[k] - min[k]))
        }
      } else floats(n).forEach((value, i) => put(i, k, value))
    }
    if (box) {
      for (let i = 0; i < n; i += 1, at += 3) {
        const [x, y, z] = [view.getInt8(at), view.getInt8(at + 1), view.getInt8(at + 2)]
        const length = Math.hypot(x, y, z)
        put(i, 3, x / length)
        put(i, 4, y / length)
        put(i, 5, z / length)
      }
    } else for (const k of [3, 4, 5]) floats(n).forEach((value, i) => put(i, k, value))
    for (let i = 0; i < n; i += 1) {
      const color = palette[bytes[at + i] ?? 0] ?? fail('unknown color')
      const shade = (bytes[at + n * 2 + i] ?? 0) / shadeOne
      for (const k of [0, 1, 2] as const) put(i, 6 + k, color[k] * shade)
      put(i, 9, tags[bytes[at + n + i] ?? 0] ?? fail('unknown tag'))
    }
    at += n * 3
    if (box) {
      for (let i = 0; i < n; i += 1) put(i, 10, (bytes[at + i] ?? 0) / 256)
      at += n
    } else floats(n).forEach((value, i) => put(i, 10, value))
    first += n
  }

  const indices = new Uint16Array(header.indices)
  const gap = words(header.indices)
  for (let i = 0, top = 0; i < indices.length; i += 1) {
    const index = (top - gap(i)) & 0xffff
    if (index >= vertexCount) return fail('a triangle points past the last corner')
    indices[i] = index
    if (index >= top) top = index + 1
  }
  return { ...header.scene, buffer: { vertices, indices, vertexCount }, lights: floats(header.bulbs * PARTICLE_STRIDE) }
}
