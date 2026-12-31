/**
 * Reads the entrance corner exported from Blender (blueprint Phase 1;
 * format in the art folder's scripts/export_entrance.py). CANDIDATE ONLY: nothing
 * outside this folder and the lab may import it until the release is
 * approved (tests/worldCandidate.test.ts). Pure: bytes in, arrays out. It
 * checks everything before returning, so a bad file is an error with a
 * reason and never a half-drawn porch.
 */
import { PALETTE } from '../palette.ts'
import type { Rgb, Vec3 } from '../types.ts'
import { CANDIDATE_TAG } from './tags.ts'

/** Also what scripts/budgetCheck.ts looks for: this text must never reach a production build. */
export const CANDIDATE_MARK = 'tykes-world-candidate'

export const ASSET_VERSION = 2

export interface AssetGroup {
  name: string
  tag: string
  /** Turns with the front door. */
  swings: boolean
  vertices: number
  triangles: number
}

export interface EntranceAsset {
  vertexCount: number
  positions: Float32Array
  normals: Float32Array
  /** Palette color times contact shade, per vertex. */
  colors: Float32Array
  tags: Float32Array
  variations: Float32Array
  indices: Uint16Array
  anchors: Readonly<Record<string, Vec3>>
  groups: readonly AssetGroup[]
}

function refuse(reason: string): never {
  throw new Error(`[${CANDIDATE_MARK}] entrance.bin: ${reason}`)
}

type Json = Readonly<Record<string, unknown>>

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

function count(header: Json, key: string): number {
  const value = header[key]
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) refuse(`"${key}" is not a count`)
  return value
}

function vec3(value: unknown, name: string): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) refuse(`"${name}" is not a point`)
  const [x, y, z] = value as unknown[]
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' || ![x, y, z].every(Number.isFinite)) refuse(`"${name}" is not a point`)
  return [x, y, z]
}

function names(header: Json, key: string): string[] {
  const value = header[key]
  if (!Array.isArray(value) || value.length === 0) refuse(`"${key}" is empty`)
  return value.map((entry: unknown) => (typeof entry === 'string' ? entry : refuse(`"${key}" holds something that is not a name`)))
}

function lookup<T>(table: Readonly<Record<string, T>>, name: string, what: string): T {
  const value = Object.prototype.hasOwnProperty.call(table, name) ? table[name] : undefined
  return value === undefined ? refuse(`unknown ${what} "${name}"`) : value
}

function readGroups(value: unknown): AssetGroup[] {
  if (!Array.isArray(value)) refuse('no groups')
  return value.map((entry: unknown) => {
    if (!isRecord(entry)) return refuse('a group is not an object')
    const { name, tag, swings } = entry
    if (typeof name !== 'string' || typeof tag !== 'string' || typeof swings !== 'boolean') return refuse('a group is missing its name, tag or swing')
    return { name, tag, swings, vertices: count(entry, 'vertices'), triangles: count(entry, 'triangles') }
  })
}

const padded = (bytes: number): number => Math.ceil(bytes / 4) * 4

export function decodeEntrance(data: ArrayBuffer): EntranceAsset {
  if (data.byteLength < 12) refuse('too short to be an export')
  const view = new DataView(data)
  if (String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)) !== 'ATYK') refuse('not an entrance export')
  const version = view.getUint32(4, true)
  if (version !== 1 && version !== ASSET_VERSION) refuse(`unsupported version ${version}`)
  const headerLength = view.getUint32(8, true)
  if (headerLength % 4 !== 0 || 12 + headerLength > data.byteLength) refuse('the header runs past the end of the file')

  let header: unknown
  try {
    header = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 12, headerLength)))
  } catch {
    refuse('the header is not readable')
  }
  if (!isRecord(header)) refuse('the header is not an object')
  if ((version === 2) !== (header['deltaIndices'] === true)) refuse(`version ${version} has the wrong index encoding`)
  const vertexCount = count(header, 'vertices')
  const indexCount = count(header, 'indices')
  if (vertexCount > 65535 || indexCount % 3 !== 0) refuse('the counts are out of range')
  const shadeOne = count(header, 'shadeOne')
  const min = vec3(header['min'], 'min')
  const max = vec3(header['max'], 'max')
  if (!(min[0] < max[0] && min[1] < max[1] && min[2] < max[2])) refuse('the bounds are empty')

  const bytesAt = 12 + headerLength + padded(vertexCount * 6)
  const indicesAt = bytesAt + padded(vertexCount * 7)
  if (data.byteLength !== indicesAt + indexCount * 2) refuse(`${data.byteLength} bytes, expected ${indicesAt + indexCount * 2}`)

  const colorOf: Rgb[] = names(header, 'palette').map((name) => lookup<Rgb>(PALETTE, name, 'palette color'))
  const tagOf: number[] = names(header, 'tags').map((name) => lookup<number>(CANDIDATE_TAG, name, 'tag'))

  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const colors = new Float32Array(vertexCount * 3)
  const tags = new Float32Array(vertexCount)
  const variations = new Float32Array(vertexCount)
  const colorAt = bytesAt + vertexCount * 3
  for (let i = 0; i < vertexCount; i += 1) {
    const color = colorOf[view.getUint8(colorAt + i)]
    const tag = tagOf[view.getUint8(colorAt + vertexCount + i)]
    if (color === undefined || tag === undefined) refuse(`vertex ${i} has no color or tag`)
    const shade = view.getUint8(colorAt + vertexCount * 2 + i) / shadeOne
    tags[i] = tag
    variations[i] = view.getUint8(colorAt + vertexCount * 3 + i) / 256
    const nx = view.getInt8(bytesAt + i * 3)
    const ny = view.getInt8(bytesAt + i * 3 + 1)
    const nz = view.getInt8(bytesAt + i * 3 + 2)
    const length = Math.hypot(nx, ny, nz)
    if (length < 100) refuse(`vertex ${i} has no direction`)
    normals.set([nx / length, ny / length, nz / length], i * 3)
    for (const k of [0, 1, 2] as const) {
      const unit = (view.getInt16(12 + headerLength + (i * 3 + k) * 2, true) + 32767) / 65534
      positions[i * 3 + k] = min[k] + unit * (max[k] - min[k])
      colors[i * 3 + k] = color[k] * shade
    }
  }
  const indices = new Uint16Array(indexCount)
  for (let i = 0; i < indexCount; i += 1) {
    // V2 stores successive differences modulo 65536 so repeated topology compresses together.
    const value = view.getUint16(indicesAt + i * 2, true)
    const index = version === 1 ? value : (value + (indices[i - 1] ?? 0)) & 0xffff
    if (index >= vertexCount) refuse(`triangle ${Math.floor(i / 3)} points at vertex ${index}, past the last one`)
    indices[i] = index
  }

  const anchorsIn = header['anchors']
  if (!isRecord(anchorsIn)) refuse('no anchors')
  const anchors = Object.fromEntries(Object.entries(anchorsIn).map(([name, at]) => [name, vec3(at, name)]))
  const groups = readGroups(header['groups'])
  if (groups.reduce((n, group) => n + group.vertices, 0) !== vertexCount) refuse('the groups do not add up')
  return { vertexCount, positions, normals, colors, tags, variations, indices, anchors, groups }
}
