/**
 * The entrance modelled in Blender (blueprint Phase 1): the export is whole
 * and matches its manifest, a damaged one is refused with a reason, it
 * replaces the built-in entrance and nothing else, the door swings clear, and
 * no visitor can reach any of it yet.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { decodeEntrance } from '../src/world/candidate/asset.ts'
import { CORNER, entranceVertices, withEntrance } from '../src/world/candidate/entrance.ts'
import { CANDIDATE_TAG } from '../src/world/candidate/tags.ts'
import { STRIDE, TAG } from '../src/world/geometry.ts'
import { buildYard, YARD_LAYOUT } from '../src/world/scenes/yard.ts'

const FOLDER = 'src/world/candidate'
const raw = readFileSync(join(FOLDER, 'entrance.bin'))
const file = Uint8Array.from(raw)
/** A fresh copy of `data` in a buffer of its own. */
function copyOf(data: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(data.byteLength)
  new Uint8Array(copy).set(data)
  return copy
}
const bytes = (): ArrayBuffer => copyOf(file)
const manifest = JSON.parse(readFileSync(join(FOLDER, 'entrance.manifest.json'), 'utf8')) as {
  sha256: string
  bytes: number
  vertices: number
  indices: number
}

const asset = decodeEntrance(bytes())
const live = buildYard(1)
const yard = withEntrance(live, asset)

void describe('the entrance export', () => {
  void it('is the file its manifest describes', () => {
    assert.equal(createHash('sha256').update(file).digest('hex'), manifest.sha256)
    assert.equal(file.byteLength, manifest.bytes)
    assert.equal(asset.vertexCount, manifest.vertices)
    assert.equal(asset.indices.length, manifest.indices)
  })

  void it('holds only finite values and no flat triangles', () => {
    for (const run of [asset.positions, asset.normals, asset.colors, asset.tags, asset.variations]) assert.ok(run.every(Number.isFinite))
    const at = (i: number, k: number) => asset.positions[i * 3 + k] ?? NaN
    for (let t = 0; t < asset.indices.length; t += 3) {
      const [a = 0, b = 0, c = 0] = asset.indices.subarray(t, t + 3)
      const u = [0, 1, 2].map((k) => at(b, k) - at(a, k))
      const v = [0, 1, 2].map((k) => at(c, k) - at(a, k))
      const [ux = 0, uy = 0, uz = 0] = u
      const [vx = 0, vy = 0, vz = 0] = v
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
      assert.ok(area > 1e-9, `triangle ${t / 3}`)
    }
  })

  const damaged = (change: (view: DataView) => void): ArrayBuffer => {
    const copy = bytes()
    change(new DataView(copy))
    return copy
  }
  /** The same file with its header text changed, kept the same length. */
  const reworded = (from: string, to: string): ArrayBuffer => {
    assert.equal(from.length, to.length)
    const text = raw.toString('latin1')
    assert.ok(text.includes(from), from)
    return copyOf(Uint8Array.from(Buffer.from(text.replace(from, to), 'latin1')))
  }

  void it('refuses a damaged file, and says why', () => {
    assert.throws(() => decodeEntrance(new ArrayBuffer(4)), /too short/)
    assert.throws(() => decodeEntrance(damaged((v) => v.setUint8(0, 0))), /not an entrance export/)
    assert.throws(() => decodeEntrance(damaged((v) => v.setUint32(4, 2, true))), /version 2/)
    assert.throws(() => decodeEntrance(damaged((v) => v.setUint32(8, 0xfffffffc, true))), /past the end/)
    assert.throws(() => decodeEntrance(bytes().slice(0, file.byteLength - 2)), /expected/)
    assert.throws(() => decodeEntrance(damaged((v) => v.setUint16(file.byteLength - 2, 65535, true))), /past the last one/)
    assert.throws(() => decodeEntrance(reworded('"boxwood"', '"boxwooh"')), /unknown palette color "boxwooh"/)
    assert.throws(() => decodeEntrance(reworded('"porchGlass","metal"', '"porchGlass","metla"')), /unknown tag "metla"/)
  })
})

void describe('the yard with the Blender entrance', () => {
  const at = (i: number, k: number) => yard.buffer.vertices[i * STRIDE + k] ?? NaN
  const added = yard.buffer.vertexCount - asset.vertexCount

  void it('takes out whole parts, never part of one', () => {
    const drop = entranceVertices(live.buffer)
    for (let t = 0; t < live.buffer.indices.length; t += 3) {
      const cut = [0, 1, 2].filter((k) => drop[live.buffer.indices[t + k] ?? 0] === true).length
      assert.ok(cut === 0 || cut === 3, `triangle ${t / 3}`)
    }
  })

  void it('keeps every part outside the entrance exactly, in order', () => {
    const drop = entranceVertices(live.buffer)
    let next = 0
    for (let i = 0; i < live.buffer.vertexCount; i += 1) {
      if (drop[i] === true) continue
      for (let k = 0; k < STRIDE; k += 1) assert.equal(at(next, k), live.buffer.vertices[i * STRIDE + k], `vertex ${i}`)
      next += 1
    }
    assert.equal(next, added)
  })

  void it('takes out the whole built-in door, sign, lamp glass and flag', () => {
    const present = new Set<number>()
    for (let i = 0; i < added; i += 1) present.add(at(i, 9))
    for (const tag of [TAG.door, TAG.doorSign, TAG.porchGlass, TAG.flag]) assert.ok(!present.has(tag), `tag ${tag}`)
    for (let i = added; i < yard.buffer.vertexCount; i += 1) present.add(at(i, 9))
    for (const tag of [TAG.door, TAG.doorSign, TAG.porchGlass, TAG.flag, TAG.window, TAG.photo, CANDIDATE_TAG.metal, CANDIDATE_TAG.doorMetal]) assert.ok(present.has(tag), `tag ${tag}`)
  })

  void it('stays inside the approved size', () => {
    assert.ok(yard.buffer.vertexCount <= 60_000, `${yard.buffer.vertexCount} vertices`)
    assert.ok(file.byteLength <= 300_000)
  })

  void it('leaves the live yard alone', () => {
    assert.deepStrictEqual(live, buildYard(1))
  })

  void it('hangs the lettering on the flat front of the sign', () => {
    const frame = yard.lettering?.doorSign
    assert.ok(frame !== undefined)
    let front = -Infinity
    for (let i = added; i < yard.buffer.vertexCount; i += 1) if (at(i, 9) === TAG.doorSign && at(i, 5) > 0.9) front = Math.max(front, at(i, 2))
    assert.ok(Math.abs(front - (frame.center[2] + 0.015)) < 0.001, `front at ${front}`)
    assert.deepStrictEqual([frame.width, frame.height], [YARD_LAYOUT.doorSign.width, YARD_LAYOUT.doorSign.height])
  })

  void it('keeps the click area on the door', () => {
    for (const name of ['doorTopLeft', 'doorBottomRight'] as const) {
      const [a, b] = [live.anchors[name], yard.anchors[name]]
      assert.ok(a !== undefined && b !== undefined)
      for (const k of [0, 1, 2] as const) assert.ok(Math.abs(a[k] - b[k]) < 0.001, `${name} ${k}`)
    }
  })

  void it('swings the door clear of its casing, the lamp, the ivy and the step', () => {
    const hinge = yard.door?.hinge
    assert.ok(hinge !== undefined)
    const fixed = new Set(['casing', 'sconce', 'sconce-glass', 'mailbox-body', 'ivy', 'awning', 'step'])
    const obstacles: { name: string; points: number[][] }[] = []
    // Each swinging part as the box it fills with the door shut. Of the hardware only the knob side stands out; the hinges turn in place.
    const boxes: { name: string; min: number[]; max: number[] }[] = []
    let first = 0
    for (const group of asset.groups) {
      const points = Array.from({ length: group.vertices }, (_, i) => [0, 1, 2].map((k) => asset.positions[(first + i) * 3 + k] ?? NaN))
      if (group.swings) {
        const solid = group.name === 'door-hardware' ? points.filter((p) => (p[0] ?? 0) > YARD_LAYOUT.door.x) : points
        const side = (k: number) => solid.map((p) => p[k] ?? NaN)
        boxes.push({ name: group.name, min: [0, 1, 2].map((k) => Math.min(...side(k))), max: [0, 1, 2].map((k) => Math.max(...side(k))) })
      } else if (fixed.has(group.name)) obstacles.push({ name: group.name, points })
      first += group.vertices
    }
    assert.equal(boxes.length, 4)
    assert.equal(obstacles.length, fixed.size)
    // The shader opens the door by 1.25 radians (shaders.ts). Turn each fixed point back by the same angle and see if it lands in a door part.
    for (let step = 0; step <= 25; step += 1) {
      const angle = (step / 25) * 1.25
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      for (const { name, points } of obstacles) {
        for (const [x = 0, y = 0, z = 0] of points) {
          const [dx, dz] = [x - hinge[0], z - hinge[2]]
          const shut = [hinge[0] + dx * c + dz * s, y, hinge[2] - dx * s + dz * c]
          for (const part of boxes) {
            const hit = [0, 1, 2].every((k) => (shut[k] ?? 0) > (part.min[k] ?? 0) + 0.001 && (shut[k] ?? 0) < (part.max[k] ?? 0) - 0.001)
            assert.ok(!hit, `${part.name} hits ${name} at ${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)}, ${angle.toFixed(2)} radians open`)
          }
        }
      }
    }
  })

  void it('fits the corner it was cut from', () => {
    let first = 0
    for (const group of asset.groups) {
      if (group.name !== 'siding') {
        for (let i = first; i < first + group.vertices; i += 1) {
          for (const k of [0, 1, 2] as const) {
            const value = asset.positions[i * 3 + k] ?? NaN
            assert.ok(value >= CORNER.min[k] - 0.02 && value <= CORNER.max[k] + 0.02, `${group.name} ${k} ${value}`)
          }
        }
      }
      first += group.vertices
    }
  })
})

void describe('the candidate stays in the lab', () => {
  void it('is imported only by its own folder and the development lab', () => {
    const offenders = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map((path) => path.replaceAll('\\', '/'))
      .filter((path) => /\.tsx?$/.test(path) && !path.startsWith('world/candidate/') && path !== 'world/lab/WorldLab.tsx')
      .filter((path) => /from '[^']*candidate\//.test(readFileSync(join('src', path), 'utf8')) || /import\('[^']*candidate\//.test(readFileSync(join('src', path), 'utf8')))
    assert.deepStrictEqual(offenders, [])
  })

  void it('has nothing in public/', () => {
    assert.deepStrictEqual(readdirSync('public', { recursive: true, encoding: 'utf8' }).filter((path) => /entrance|\.bin$|\.blend/.test(path)), [])
  })
})
