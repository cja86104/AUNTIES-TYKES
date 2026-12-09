/**
 * The Yard as the owner's own house (design 2026-12-05, sections 1 and 2):
 * a long low ranch with her front, her Japanese maple, evergreens and the
 * street. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { STRIDE, TAG } from '../src/world/geometry.ts'
import { PALETTE } from '../src/world/palette.ts'
import { buildYard, YARD_LAYOUT as L } from '../src/world/scenes/yard.ts'
import type { Rgb } from '../src/world/types.ts'

const yard = buildYard(1)
const { vertices, vertexCount } = yard.buffer
const at = (i: number, k: number) => vertices[i * STRIDE + k] ?? NaN
const same = (i: number, color: Rgb) => Math.abs(at(i, 6) - Math.fround(color[0])) < 1e-6 && Math.abs(at(i, 7) - Math.fround(color[1])) < 1e-6 && Math.abs(at(i, 8) - Math.fround(color[2])) < 1e-6
const where = (test: (i: number) => boolean): number[] => {
  const found: number[] = []
  for (let i = 0; i < vertexCount; i += 1) if (test(i)) found.push(i)
  return found
}
const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

void describe('section 1: her house', () => {
  void it('is a long, low, one-storey ranch with a shallow roof', () => {
    assert.ok(L.house.width >= 4 * L.house.height, 'long')
    assert.ok(L.house.rise <= 0.5 * L.house.height, 'shallow roof')
    const top = L.house.height + L.house.rise + 0.2
    const tooTall = where((i) => at(i, 9) === TAG.solid && Math.abs(at(i, 2)) < L.house.depth / 2 + 1 && Math.abs(at(i, 0)) < L.house.width / 2 && at(i, 1) > top)
    assert.deepStrictEqual(tooTall, [], 'nothing on the house rises above one storey (no chimney)')
  })

  void it('has navy shutters, a brick base and white siding lines', () => {
    for (const color of [PALETTE.shutter, PALETTE.brick, PALETTE.sidingLine]) assert.ok(where((i) => same(i, color)).length > 0)
    assert.ok(luma(PALETTE.shutter) < 0.2, 'shutters are dark navy')
    const brick = where((i) => same(i, PALETTE.brick))
    assert.ok(brick.every((i) => at(i, 0) < L.door.x), 'brick only left of the door')
  })

  void it('has a dark front door like hers, hinged on its left edge', () => {
    assert.ok(luma(PALETTE.door) < 0.3, 'door is dark')
    const door = where((i) => Math.abs(at(i, 9) - TAG.door) < 0.01)
    assert.ok(door.length >= 24)
    assert.ok(Math.abs(Math.min(...door.map((i) => at(i, 0))) - (yard.door?.hinge[0] ?? NaN)) < 0.06)
  })

  void it('has a striped awning over the door, not a porch', () => {
    const awning = where((i) => same(i, PALETTE.awningStripe))
    assert.ok(awning.length > 0)
    assert.ok(awning.every((i) => Math.abs(at(i, 0) - L.door.x) < 1.2 && at(i, 1) > 2.0), 'awning sits over the door')
    assert.ok(where((i) => same(i, PALETTE.porch)).length === 0, 'no porch')
  })

  void it('mounts the mailbox on the wall by the door', () => {
    const mailbox = yard.anchors.mailbox
    assert.ok(mailbox !== undefined)
    assert.ok(Math.abs(mailbox[2] - L.front) < 0.35 && Math.abs(mailbox[0] - L.door.x) < 1.5)
  })

  void it('hangs the rainbow photo in the bay window, big', () => {
    const photo = yard.decals?.photo
    assert.ok(photo !== undefined)
    assert.ok(photo[2] - photo[0] >= 1.8 && photo[3] - photo[1] >= 1.25, 'at least 1.8 × 1.25')
    assert.ok(photo[0] > L.bay.x - L.bay.width / 2 && photo[2] < L.bay.x + L.bay.width / 2, 'inside the bay')
    assert.ok((yard.anchors.porchWall?.[2] ?? 0) > L.front + 0.2, 'the bay stands out from the wall')
    const before = where((i) => at(i, 9) === TAG.solid && at(i, 0) > photo[0] && at(i, 0) < photo[2] && at(i, 1) > photo[1] && at(i, 1) < photo[3] && at(i, 2) > (yard.anchors.porchWall?.[2] ?? 0) + 0.05 && at(i, 2) < L.front + 6)
    assert.deepStrictEqual(before, [], 'nothing solid in front of the photo')
  })

  void it('keeps the bay window’s little roof under the main roof, never poking through it', () => {
    const bonnet = where((i) => same(i, PALETTE.bonnet))
    assert.ok(bonnet.length > 0)
    // The main roof: eaves at the wall top, L.front + overhang out; ridge L.house.rise higher at z = 0.
    const eaveZ = L.house.depth / 2 + L.house.overhang
    const roofAt = (z: number) => L.house.height + (L.house.rise * (eaveZ - Math.abs(z))) / eaveZ
    for (const i of bonnet) assert.ok(at(i, 1) < roofAt(at(i, 2)) - 0.02, `bonnet vertex ${i} at y ${at(i, 1).toFixed(2)} under the roof's ${roofAt(at(i, 2)).toFixed(2)}`)
  })

  void it('has a carport on the right end with a railing', () => {
    assert.ok(L.carport.x0 >= L.house.width / 2 - 0.01)
    assert.ok((yard.anchors.carport?.[0] ?? 0) > L.house.width / 2)
    assert.ok(where((i) => same(i, PALETTE.trim) && at(i, 0) > L.carport.x0 && at(i, 1) < 1.2).length > 0, 'railing')
  })
})

void describe('section 2: her yard', () => {
  void it('has her Japanese maple, left and in front of the house, red all year', () => {
    const maple = where((i) => Math.abs(at(i, 9) - TAG.maple) < 0.01)
    assert.ok(maple.length > 200, `${maple.length} maple vertices`)
    assert.ok(L.maple[0] < -L.house.width / 2 && L.maple[2] > L.front, 'left and in front')
    const bounds = yard.leafBounds
    assert.ok(bounds !== undefined)
    for (const i of maple) {
      for (const k of [0, 1, 2] as const) assert.ok(at(i, k) >= bounds.min[k] - 1e-6 && at(i, k) <= bounds.max[k] + 1e-6, 'inside leafBounds')
    }
    assert.ok(luma(PALETTE.maple) < 0.35 && PALETTE.maple[0] > PALETTE.maple[1] * 2 && PALETTE.maple[0] > PALETTE.maple[2] * 1.8, 'deep red, clearly red at a distance')
  })

  void it('keeps the hedges evergreen: solid, not a canopy that turns', () => {
    const hedges = where((i) => same(i, PALETTE.boxwood))
    assert.ok(hedges.length > 0)
    assert.ok(hedges.every((i) => at(i, 9) === TAG.solid))
  })

  void it('has tall trees and a spruce behind the house', () => {
    const spruce = where((i) => same(i, PALETTE.spruce))
    assert.ok(spruce.length > 0 && spruce.every((i) => at(i, 2) < -L.house.depth / 2))
    assert.ok(Math.max(...spruce.map((i) => at(i, 1))) > 8, 'the spruce is tall')
    const behind = where((i) => at(i, 9) === TAG.canopy && at(i, 2) < -L.house.depth / 2)
    assert.ok(behind.length > 0 && Math.max(...behind.map((i) => at(i, 1))) > 8, 'tall leafy trees behind')
  })

  void it('has the sidewalk, and the driveway from the carport to the street', () => {
    const drive = where((i) => same(i, PALETTE.asphalt))
    assert.ok(drive.length > 0)
    const xs = drive.map((i) => at(i, 0))
    const zs = drive.map((i) => at(i, 2))
    assert.ok(Math.min(...xs) >= L.carport.x0 - 0.5, 'driveway under the carport side')
    assert.ok(Math.min(...zs) <= L.front && Math.max(...zs) >= L.sidewalkZ, 'from the carport past the sidewalk')
    assert.ok(where((i) => same(i, PALETTE.sidewalk)).length > 0)
  })

  void it('mows the lawn in stripes', () => {
    assert.ok(where((i) => same(i, PALETTE.grassStripe)).length > 0)
  })

  void it('has no picket fence, gate, post mailbox or swing', () => {
    assert.deepStrictEqual(where((i) => same(i, PALETTE.rope)), [])
    assert.deepStrictEqual(where((i) => same(i, PALETTE.fence)), [])
    assert.equal(yard.anchors.swing, undefined)
  })
})

void describe('the roof reads as roof, not snow', () => {
  void it('is a mid grey well below the e2e near-white line, even in full sun', () => {
    // e2e calls a pixel near-white when every channel is over 0.7; noon sun
    // brightens a surface by up to about a fifth.
    assert.ok(Math.max(...PALETTE.roof) * 1.2 < 0.75, `roof ${PALETTE.roof.map((x) => x.toFixed(2)).join(', ')}`)
  })
})
