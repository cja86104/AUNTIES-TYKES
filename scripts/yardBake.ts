/**
 * The packing behind scripts/bake-yard.ts, kept apart so the tests can run it
 * without writing anything.
 */
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { decodeEntrance, type EntranceAsset } from '../src/world/art/asset.ts'
import { withEntrance } from '../src/world/art/entrance.ts'
import { STRIDE, TAG } from '../src/world/geometry.ts'
import { PALETTE } from '../src/world/palette.ts'
import { PARTICLE_STRIDE } from '../src/world/particles.ts'
import type { SceneSpec } from '../src/world/sceneSpec.ts'
import { buildYard } from '../src/world/scenes/yard.ts'
import type { Rgb, Vec3 } from '../src/world/types.ts'
import { YARD_MAGIC, YARD_VERSION, type LayerHeader, type YardHeader } from '../src/world/yardFile.ts'

export const ART = ['entrance', 'architecture', 'trees', 'garden', 'interior'] as const

interface Source {
  asset: EntranceAsset
  bytes: Uint8Array
}

function read(name: (typeof ART)[number]): Source {
  const bytes = Uint8Array.from(readFileSync(new URL(`../src/world/art/${name}.bin`, import.meta.url)))
  return { asset: decodeEntrance(bytes.buffer), bytes }
}

/** The whole yard as the browser will have it, before packing. */
export function assembleYard(): { yard: SceneSpec; sources: Source[] } {
  const sources = ART.map(read)
  const [entrance, architecture, trees, garden, interior] = sources.map(({ asset }) => asset)
  if (!entrance) throw new Error('No entrance')
  return { yard: withEntrance(buildYard(1), entrance, architecture, trees, garden, interior), sources }
}

const words = (values: readonly number[]): Uint8Array =>
  Uint8Array.from([...values.map((value) => value & 255), ...values.map((value) => (value >> 8) & 255)])
const floats = (values: ArrayLike<number>): Uint8Array => new Uint8Array(Float32Array.from(values).buffer)

/** A Blender layer, its numbers taken straight from its export (art/asset.ts has that format). */
function modelled({ asset, bytes }: Source): { header: LayerHeader; columns: Uint8Array[] } {
  const n = asset.vertexCount
  const view = new DataView(bytes.buffer)
  const start = 12 + view.getUint32(8, true)
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, start))) as { palette: (keyof typeof PALETTE)[]; tags: (keyof typeof TAG)[]; shadeOne: number; min: Vec3; max: Vec3 }
  const rest = start + Math.ceil((n * 6) / 4) * 4
  const steps = [0, 1, 2].map((k) => {
    let last = 0
    return words(Array.from({ length: n }, (_, i) => {
      const value = view.getUint16(start + (i * 3 + k) * 2, true)
      const step = (value - last) & 0xffff
      last = value
      return step
    }))
  })
  return {
    header: { vertices: n, palette: header.palette.map((name) => PALETTE[name]), tags: header.tags.map((name) => TAG[name]), shadeOne: header.shadeOne, box: [header.min, header.max] },
    // Normals, then color, tag, shade and variation, lie in the export as they do in yard.bin.
    columns: [...steps, bytes.subarray(rest, rest + n * 7)],
  }
}

/** What is left of the drawn yard: the first `n` vertices of the scene, as they are. */
function drawn(vertices: Float32Array, n: number): { header: LayerHeader; columns: Uint8Array[] } {
  const column = (k: number): number[] => Array.from({ length: n }, (_, i) => vertices[i * STRIDE + k] ?? NaN)
  const palette: Rgb[] = []
  const tags: number[] = []
  const place = <T>(list: T[], same: (entry: T) => boolean, value: T): number => {
    const found = list.findIndex(same)
    return found >= 0 ? found : list.push(value) - 1
  }
  const [r, g, b, tag] = [6, 7, 8, 9].map(column)
  if (!r || !g || !b || !tag) throw new Error('No colors')
  const colorOf = r.map((red, i) => {
    const color: Rgb = [red, g[i] ?? NaN, b[i] ?? NaN]
    return place(palette, (entry) => entry.every((value, k) => value === color[k]), color)
  })
  const tagOf = tag.map((value) => place(tags, (entry) => entry === value, value))
  return {
    header: { vertices: n, palette, tags, shadeOne: 1 },
    columns: [...[0, 1, 2, 3, 4, 5].map((k) => floats(column(k))), Uint8Array.from(colorOf), Uint8Array.from(tagOf), new Uint8Array(n).fill(1), floats(column(10))],
  }
}

export function bakeYard(): { file: Uint8Array; plain: Uint8Array; vertices: number } {
  const { yard, sources } = assembleYard()
  const { buffer, lights, camera: _camera, cameraAt: _cameraAt, lettering, ...scene } = yard
  if (!lights || !lettering) throw new Error('The yard has lost its lights or its signs')
  const layers = [drawn(buffer.vertices, buffer.vertexCount - sources.reduce((n, { asset }) => n + asset.vertexCount, 0)), ...sources.map(modelled)]
  let top = 0
  const gaps = Array.from(buffer.indices, (index) => {
    const gap = (top - index) & 0xffff
    if (index >= top) top = index + 1
    return gap
  })
  const header: YardHeader = {
    layers: layers.map((layer) => layer.header),
    indices: buffer.indices.length,
    bulbs: lights.length / PARTICLE_STRIDE,
    scene: { ...scene, lettering },
  }
  const text = new TextEncoder().encode(JSON.stringify(header))
  const head = new Uint8Array(12 + text.length)
  head.set(new TextEncoder().encode(YARD_MAGIC))
  new DataView(head.buffer).setUint32(4, YARD_VERSION, true)
  new DataView(head.buffer).setUint32(8, text.length, true)
  head.set(text, 12)
  const plain = Uint8Array.from(Buffer.concat([head, ...layers.flatMap((layer) => layer.columns), words(gaps), floats(lights)]))
  return { file: Uint8Array.from(gzipSync(plain, { level: 9 })), plain, vertices: buffer.vertexCount }
}
