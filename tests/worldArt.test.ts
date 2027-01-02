/**
 * The entrance modelled in Blender (blueprint Phase 1): the export is whole
 * and matches its manifest, a damaged one is refused with a reason, it
 * replaces the built-in entrance and nothing else, and the door swings clear.
 * The file visitors get is checked in worldYardFile.test.ts.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { gzipSync } from 'node:zlib'
import { decodeEntrance } from '../src/world/art/asset.ts'
import { carportLapEdges, CORNER, entranceVertices, withEntrance } from '../src/world/art/entrance.ts'
import { STRIDE, TAG } from '../src/world/geometry.ts'
import { PARTICLE_STRIDE } from '../src/world/particles.ts'
import { seasonOn } from '../src/world/season.ts'
import { buildYard, YARD_LAYOUT } from '../src/world/scenes/yard.ts'

const FOLDER = 'src/world/art'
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

void describe('Phase 3 architectural layer', () => {
  const source = Uint8Array.from(readFileSync(join(FOLDER, 'architecture.bin')))
  const detail = decodeEntrance(copyOf(source))
  const full = withEntrance(live, asset, detail)

  void it('matches the Blender manifest and combined delivery limits', () => {
    const record: unknown = JSON.parse(readFileSync(join(FOLDER, 'architecture.manifest.json'), 'utf8'))
    assert.ok(typeof record === 'object' && record !== null && 'sha256' in record &&
      'groups' in record && 'vertices' in record && 'indices' in record)
    assert.equal(createHash('sha256').update(source).digest('hex'), record.sha256)
    assert.deepEqual(detail.groups, record.groups)
    assert.equal(detail.vertexCount, record.vertices)
    assert.equal(detail.indices.length, record.indices)
    assert.ok(gzipSync(file).length + gzipSync(source).length <= 300_000)
    assert.ok(full.buffer.vertexCount <= 60_000)
    assert.equal(full.buffer.vertexCount, yard.buffer.vertexCount + detail.vertexCount + carportLapEdges(detail).vertexCount)
  })

  void it('keeps the approved entry, seasonal geometry and attachments intact', () => {
    const { buffer, ...bindings } = full
    assert.deepEqual({ ...bindings, buffer: yard.buffer }, yard)
    const edges = carportLapEdges(detail)
    const drawnVertices = yard.buffer.vertexCount - asset.vertexCount
    const drawnIndices = yard.buffer.indices.length - asset.indices.length
    const start = drawnVertices * STRIDE
    const end = start + edges.vertices.length
    assert.deepEqual(buffer.vertices.subarray(0, start), yard.buffer.vertices.subarray(0, start))
    assert.deepEqual(buffer.indices.subarray(0, drawnIndices), yard.buffer.indices.subarray(0, drawnIndices))
    assert.deepEqual(buffer.vertices.subarray(start, end), edges.vertices)
    assert.deepEqual(buffer.vertices.subarray(end, end + asset.vertexCount * STRIDE), yard.buffer.vertices.subarray(start))
    edges.indices.forEach((index, i) => {
      assert.equal(buffer.indices[drawnIndices + i], index + drawnVertices)
    })
    asset.indices.forEach((index, i) => {
      assert.equal(buffer.indices[drawnIndices + edges.indices.length + i], index + drawnVertices + edges.vertexCount)
    })
    assert.ok(detail.tags.every((tag) => tag === TAG.solid))
    assert.ok(buffer.vertices.every(Number.isFinite))
    detail.indices.forEach((index, i) => {
      assert.equal(buffer.indices[yard.buffer.indices.length + edges.indices.length + i], index + yard.buffer.vertexCount + edges.vertexCount)
    })
  })

  void it('gives every interior carport lap a visible bevel across the full side wall', () => {
    const { vertices, vertexCount, indices } = carportLapEdges(detail)
    assert.equal(vertexCount, 15 * 4)
    assert.equal(indices.length, 15 * 6)
    const wall = YARD_LAYOUT.carport.x0
    for (let i = 0; i < vertexCount; i += 4) {
      const face = Array.from({ length: 4 }, (_, j) => vertices.subarray((i + j) * STRIDE, (i + j + 1) * STRIDE))
      const ys = face.map(v => v[1] ?? NaN)
      const zs = face.map(v => v[2] ?? NaN)
      const expectedTop = 0.25 + 0.142 * (i / 4 + 1)
      assert.ok(Math.abs(Math.max(...ys) - expectedTop) < 0.001)
      assert.ok(Math.max(...ys) - Math.min(...ys) > 0.02)
      assert.ok(Math.min(...zs) < -3.48 && Math.max(...zs) > 3.48)
      assert.ok(face.every(v => (v[0] ?? 0) > wall && (v[0] ?? 0) < wall + 0.05))
      assert.ok(face.every(v => (v[3] ?? 0) > 0.5 && (v[4] ?? 0) < -0.5 && v[9] === TAG.solid))
    }
  })

  void it('runs every carport brace from its post up into the beam, with no loose end', () => {
    let start = 0
    const group = detail.groups.find((entry) => {
      if (entry.name === 'Carport gable') return true
      start += entry.vertices
      return false
    })
    assert.ok(group)
    // The braces are the only boxes here with faces that slope along the beam. A box is 24 vertices.
    const boxes: { y: number; z: number }[][] = []
    for (let first = start; first + 24 <= start + group.vertices;) {
      const rows = Array.from({ length: 24 }, (_, i) => first + i)
      const sloped = rows.filter((i) => Math.abs(detail.normals[i * 3 + 1] ?? 0) > 0.3 && Math.abs(detail.normals[i * 3 + 2] ?? 0) > 0.3)
      if (sloped.length === 16) {
        boxes.push(rows.map((i) => ({ y: detail.positions[i * 3 + 1] ?? NaN, z: detail.positions[i * 3 + 2] ?? NaN })))
        first += 24
      } else first += 4
    }
    const { front } = YARD_LAYOUT
    const posts = [-front + 0.2, 0, front + 0.4]
    const found: string[] = []
    const beamUnderside = 2.365
    boxes.forEach((corners, n) => {
      const heights = corners.map(({ y }) => y)
      const middle = (Math.min(...heights) + Math.max(...heights)) / 2
      const foot = corners.filter(({ y }) => y < middle)
      const head = corners.filter(({ y }) => y > middle)
      const at = posts.findIndex((z) => foot.every((corner) => Math.abs(corner.z - z) < 0.1))
      assert.ok(at >= 0, `brace ${n} starts inside a post`)
      const post = posts[at] ?? NaN
      assert.ok(head.every(({ y, z }) => y > beamUnderside && Math.abs(z - post) > 0.5), `brace ${n} ends inside the beam, out from the post`)
      found.push(`${['back', 'middle', 'front'][at]} post toward the ${head.every(({ z }) => z > post) ? 'front' : 'back'}`)
    })
    // Each opening between two posts is braced at both of its ends.
    assert.deepEqual(found.sort(), ['back post toward the front', 'front post toward the back', 'middle post toward the back', 'middle post toward the front'])
  })

  void it('keeps the new roof below the live snow planes and trim clear of the door swing', () => {
    const { height, rise, depth, overhang } = YARD_LAYOUT.house
    for (let i = 0; i < detail.vertexCount; i += 1) {
      const [x = NaN, y = NaN, z = NaN] = detail.positions.subarray(i * 3, i * 3 + 3)
      const pitch = height + rise * (1 - Math.abs(z) / (depth / 2 + overhang))
      if (Math.abs(z) <= 4.2) assert.ok(y < pitch + 0.06, `roof at ${x},${y},${z}`)
      assert.ok(x < -1.2 || x > 0 || y > 2.25 || z < YARD_LAYOUT.front)
    }
  })
})

void describe('Phase 4 seasonal trees', () => {
  const architecture = Uint8Array.from(readFileSync(join(FOLDER, 'architecture.bin')))
  const source = Uint8Array.from(readFileSync(join(FOLDER, 'trees.bin')))
  const trees = decodeEntrance(copyOf(source))
  const previous = withEntrance(live, asset, decodeEntrance(copyOf(architecture)))
  const full = withEntrance(live, asset, decodeEntrance(copyOf(architecture)), trees)

  void it('replaces the old trees within the total vertex and transfer limits', () => {
    const record: unknown = JSON.parse(readFileSync(join(FOLDER, 'trees.manifest.json'), 'utf8'))
    assert.ok(record && typeof record === 'object' && 'sha256' in record && 'groups' in record)
    assert.equal(createHash('sha256').update(source).digest('hex'), record.sha256)
    assert.deepEqual(trees.groups, record.groups)
    assert.ok([file, architecture, source].reduce((sum, bytes) => sum + gzipSync(bytes).length, 0) <= 300_000)
    assert.ok(full.buffer.vertexCount <= 60_000)
    assert.ok(full.buffer.vertices.every(Number.isFinite))
    assert.ok(full.buffer.indices.every(i => i < full.buffer.vertexCount))
    for (const role of [TAG.maple, TAG.canopy, TAG.mapleWood]) {
      const count = trees.tags.filter(v => v === role).length
      assert.ok(count > 0)
      assert.equal(full.buffer.vertices.filter((v, i) => i % STRIDE === 9 && v === role).length, count)
    }
    assert.deepEqual(full.anchors, previous.anchors)
    assert.deepEqual(full.lettering, previous.lettering)
    assert.deepEqual(full.decals, previous.decals)
  })

  void it('keeps every fan on the same seasonal threshold in the color and shadow passes', () => {
    for (let i = 0; i < trees.indices.length; i += 3) {
      const [a = -1, b = -1, c = -1] = trees.indices.subarray(i, i + 3)
      assert.equal(trees.variations[a], trees.variations[b])
      assert.equal(trees.variations[a], trees.variations[c])
    }
    const phases = trees.variations.filter((_, i) => trees.tags[i] === TAG.maple)
    const shown = (date: string) => {
      const { leaf } = seasonOn(date)
      return phases.filter(t => t <= leaf).length
    }
    assert.equal(shown('2026-01-15'), 0)
    assert.ok(shown('2026-04-13') > 0)
    assert.ok(shown('2026-04-13') < shown('2026-05-01'))
    assert.equal(shown('2026-07-15'), phases.length)
    assert.ok(shown('2026-11-21') < shown('2026-10-15'))
    assert.ok(shown('2026-11-21') > 0)
  })

  void it('clears the eave and sidewalk and contains the maple inside its particle bounds', () => {
    const bounds = full.leafBounds
    assert.ok(bounds)
    for (let i = 0; i < trees.vertexCount; i++) {
      const [x = NaN, y = NaN, z = NaN] = trees.positions.subarray(i * 3, i * 3 + 3)
      assert.ok(z < YARD_LAYOUT.sidewalkZ - 0.8)
      assert.ok(z <= 0 || x < -7.25 || y > 3.2 || z > 4.3)
      if (trees.tags[i] === TAG.maple) {
        for (const k of [0, 1, 2] as const) {
          const v = trees.positions[i * 3 + k] ?? NaN
          assert.ok(v >= bounds.min[k] && v <= bounds.max[k])
        }
      }
    }
  })

  void it('preserves the carport, eave, hedge and sign strands around the new maple lights', () => {
    const before = previous.lights
    const after = full.lights
    assert.ok(before && after)
    const anchors = Object.values(trees.anchors)
    assert.ok(anchors.length > 0)
    const first = 83 * PARTICLE_STRIDE
    assert.deepEqual(after.slice(0, first), before.slice(0, first))
    assert.deepEqual(after.slice(first + anchors.length * PARTICLE_STRIDE), before.slice(209 * PARTICLE_STRIDE))
    anchors.forEach((point, i) => {
      const start = first + i * PARTICLE_STRIDE
      assert.deepEqual(after.slice(start, start + 3), Float32Array.from(point))
    })
  })
})

void describe('Phase 5 planting beds and walk', () => {
  const read = (name: string) => Uint8Array.from(readFileSync(join(FOLDER, name + '.bin')))
  const architecture = read('architecture')
  const trees = read('trees')
  const garden = read('garden')
  const house = decodeEntrance(copyOf(architecture))
  const grove = decodeEntrance(copyOf(trees))
  const landscape = decodeEntrance(copyOf(garden))
  const previous = withEntrance(live, asset, house, grove)
  const full = withEntrance(live, asset, house, grove, landscape)

  void it('restores the exact Phase 4 index stream and refuses damaged deltas', () => {
    assert.equal(createHash('sha256').update(grove.indices).digest('hex'),
      '94b0e97d9dde1a8a56d572b38b39780750cd0d8ef441d4040e830c06d3ffe79d')
    const broken = copyOf(garden)
    new DataView(broken).setUint16(garden.length - landscape.indices.byteLength, 65535, true)
    assert.throws(() => decodeEntrance(broken), /past the last one/)
  })

  void it('stays within the combined artwork allowance and leaves the door and lights alone', () => {
    const manifest: unknown = JSON.parse(readFileSync(join(FOLDER, 'garden.manifest.json'), 'utf8'))
    assert.ok(manifest && typeof manifest === 'object' && 'sha256' in manifest && 'groups' in manifest)
    assert.equal(createHash('sha256').update(garden).digest('hex'), manifest.sha256)
    assert.deepEqual(landscape.groups, manifest.groups)
    assert.ok([file, architecture, trees, garden].reduce((n, bytes) => n + gzipSync(bytes).length, 0) <= 300_000)
    assert.ok(full.buffer.vertexCount <= 60_000)
    assert.ok(full.buffer.vertices.every(Number.isFinite))
    assert.ok(full.buffer.indices.every(i => i < full.buffer.vertexCount))
    const { buffer, ...bindings } = full
    assert.deepEqual({ ...bindings, buffer: previous.buffer }, previous)
    assert.ok(buffer.vertexCount < previous.buffer.vertexCount + landscape.vertexCount)
  })

  void it('keeps the crossing, driveway and sidewalk clear and all eleven stone tops exposed', () => {
    const { driveway, sidewalkZ, door } = YARD_LAYOUT
    const stones = new Set<number>()
    const tag = TAG
    for (let i = 0; i < landscape.vertexCount; i++) {
      const role = landscape.tags[i]
      const [x = NaN, y = NaN, z = NaN] = landscape.positions.subarray(i * 3, i * 3 + 3)
      assert.ok(z < sidewalkZ - 0.75)
      if (role === tag.lawn) continue
      assert.ok(Math.abs(x - driveway.x) >= driveway.width / 2 - 0.001)
      if (role === tag.paver && y > 0.08) {
        const step = Math.round(10 * (6.55 - x) / (6.55 - door.x))
        stones.add(step)
        assert.ok(Math.abs(z - (7.65 - 2.55 * (step / 10) ** 2)) < 0.62)
      }
      if (role === tag.mulch || role === tag.stalk) {
        assert.ok(x < 5.9 || x > 7 || z < 7.05 || z > 8.2)
      }
    }
    assert.equal(stones.size, 11)
    for (const role of [tag.spring, tag.summer, tag.autumn, tag.litter, tag.hedge, tag.snowCap]) {
      assert.ok(landscape.tags.includes(role))
    }
  })
})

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
    for (const tag of [TAG.door, TAG.doorSign, TAG.porchGlass, TAG.flag, TAG.window, TAG.photo, TAG.metal, TAG.doorMetal]) assert.ok(present.has(tag), `tag ${tag}`)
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

void describe('Phase 6 window recesses and entry', () => {
  const layers = ['architecture', 'trees', 'garden', 'interior'].map(name =>
    Uint8Array.from(readFileSync(join(FOLDER, name + '.bin'))))
  const [house, grove, garden, interior] = layers.map(bytes => decodeEntrance(copyOf(bytes)))
  assert.ok(house && grove && garden && interior)
  const previous = withEntrance(live, asset, house, grove, garden)
  const full = withEntrance(live, asset, house, grove, garden, interior)

  void it('keeps the original architecture indices and fits both delivery caps', () => {
    // The Phase 3 triangles plus the middle post's second brace (blueprint Revision 16).
    assert.equal(createHash('sha256').update(house.indices).digest('hex'),
      '0cc07a02f7baf65f86b02726845caf57714e09229363268093077007669e5878')
    const manifest: unknown = JSON.parse(readFileSync(join(FOLDER, 'interior.manifest.json'), 'utf8'))
    assert.ok(manifest && typeof manifest === 'object' && 'groups' in manifest && 'sha256' in manifest)
    assert.deepEqual(interior.groups, manifest.groups)
    const source = layers[3]
    assert.ok(source)
    assert.equal(createHash('sha256').update(source).digest('hex'), manifest.sha256)
    assert.ok([file, ...layers].reduce((n, bytes) => n + gzipSync(bytes).length, 0) <= 300_000)
    assert.ok(full.buffer.vertexCount <= 60_000)
  })

  void it('keeps the doorway clear and the rainbow behind the original glass line', () => {
    const { buffer, ...bindings } = full
    const { buffer: old, ...before } = previous
    assert.deepEqual(bindings, before)
    assert.ok(buffer.vertexCount < old.vertexCount + interior.vertexCount)
    assert.ok(interior.positions.every(Number.isFinite))
    assert.ok(interior.groups.every(group => !group.swings))
    assert.ok(interior.tags.includes(TAG.entry))
    assert.ok(interior.tags.includes(TAG.room))
    let photo = 0
    for (let i = 0; i < buffer.vertexCount; i++) {
      const tag = buffer.vertices[i * STRIDE + 9]
      const z = buffer.vertices[i * STRIDE + 2] ?? NaN
      assert.notEqual(tag, TAG.window)
      if (tag === TAG.entry) assert.ok(z < 3.57)
      if (tag === TAG.photo) {
        assert.ok(Math.abs(z - 3.846) < 0.001)
        photo++
      }
    }
    assert.equal(photo, 4)
  })
})
