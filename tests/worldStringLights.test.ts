/**
 * The Yard's string lights (owner's request, 2026-12-09): up 12-01, down
 * after 01-06; bulbs hanging along the front eave (none up on the roof, none
 * round the door or the windows), the door and windows, the
 * carport post, her maple, the bushes and the yard sign; warm white with
 * clear colors between. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PARTICLE_STRIDE } from '../src/world/particles.ts'
import { PALETTE, PALETTE_VALUES } from '../src/world/palette.ts'
import { buildYard, YARD_LAYOUT as L } from '../src/world/scenes/yard.ts'
import { seasonOn } from '../src/world/season.ts'
import { BULB_COLORS, LightString } from '../src/world/stringLights.ts'
import type { Vec3 } from '../src/world/types.ts'

const yard = buildYard(1)
const data = yard.lights ?? new Float32Array(0)
const bulbs: { at: Vec3; phase: number; speed: number; size: number; color: number }[] = []
for (let o = 0; o < data.length; o += PARTICLE_STRIDE) {
  bulbs.push({ at: [data[o] ?? NaN, data[o + 1] ?? NaN, data[o + 2] ?? NaN], phase: data[o + 3] ?? NaN, speed: data[o + 4] ?? NaN, size: data[o + 5] ?? NaN, color: data[o + 6] ?? NaN })
}
const near = (point: Vec3, reach: number) => bulbs.filter((b) => Math.hypot(b.at[0] - point[0], b.at[1] - point[1], b.at[2] - point[2]) < reach).length

void describe('the lights season', () => {
  void it('is up from 12-01 through 01-06 and down otherwise', () => {
    for (const date of ['2026-12-01', '2026-12-09', '2026-12-31', '2027-01-01', '2027-12-01', '2028-01-06']) assert.equal(seasonOn(date).lights, 1, date)
    for (const date of ['2026-11-30', '2027-01-07', '2027-02-14', '2027-07-04', '2026-10-31']) assert.equal(seasonOn(date).lights, 0, date)
  })

  void it('honors the one-time early takedown from Jan 2 through Jan 6, 2027', () => {
    for (let day = 2; day <= 6; day += 1) assert.equal(seasonOn(`2027-01-0${day}`).lights, 0)
  })
})

void describe('the bulbs', () => {
  void it('are points, not scene geometry, and a few hundred of them', () => {
    assert.equal(data.length % PARTICLE_STRIDE, 0)
    assert.ok(bulbs.length >= 300 && bulbs.length <= 900, `${bulbs.length} bulbs`)
    assert.ok(yard.buffer.vertexCount <= 40_000)
  })

  void it('are half warm white, the rest clear palette colors that are not the scene’s own mixes', () => {
    const white = bulbs.filter((b) => b.color === 0).length
    assert.ok(Math.abs(white / bulbs.length - 0.5) < 0.02, `${white} of ${bulbs.length} white`)
    for (const b of bulbs) assert.ok(Number.isInteger(b.color) && b.color >= 0 && b.color < BULB_COLORS.length)
    assert.equal(new Set(bulbs.map((b) => b.color)).size, 6, 'every color is used')
    const named = [PALETTE.bulbWhite, PALETTE.bulbRed, PALETTE.bulbGold, PALETTE.bulbBlue, PALETTE.bulbPink, PALETTE.bulbGreen]
    assert.deepStrictEqual([...BULB_COLORS], named)
    for (const color of named) assert.ok(PALETTE_VALUES.includes(color))
    for (const other of [PALETTE.wall, PALETTE.trim, PALETTE.snow, PALETTE.shutter, PALETTE.grass, PALETTE.roof]) {
      for (const color of named.slice(1)) assert.notDeepStrictEqual(color, other)
    }
  })

  void it('twinkle on their own beats: neighbours never in step', () => {
    for (let i = 1; i < bulbs.length; i += 1) {
      const a = bulbs[i - 1]
      const b = bulbs[i]
      assert.ok(a !== undefined && b !== undefined)
      assert.ok(Math.abs(a.phase - b.phase) > 0.05 || Math.abs(a.speed - b.speed) > 0.05, `bulbs ${i - 1} and ${i}`)
      assert.ok(b.phase >= 0 && b.phase < 1 && b.speed > 1 && b.size > 0.1)
    }
  })

  void it('are on each place she asked for', () => {
    const front = L.front
    assert.ok(bulbs.filter((b) => b.at[1] > L.house.height - 0.4 && b.at[1] < L.house.height && b.at[2] > front + 0.5).length > 40, 'the front eave')
    assert.equal(bulbs.filter((b) => b.at[1] > L.house.height + 0.3 && Math.abs(b.at[2]) < L.front).length, 0, 'none up on the roof')
    assert.ok(near([L.carport.x1 - 0.15, 1.3, front + 0.4], 1.4) >= 15, 'the carport post by the driveway')
    // Nothing on the wall face between the bush tops and the eave string.
    const onWall = (b: { at: Vec3 }, x0: number, x1: number) => b.at[0] > x0 && b.at[0] < x1 && b.at[1] > 1.1 && b.at[1] < 2.3 && b.at[2] < front + 0.9
    assert.equal(bulbs.filter((b) => onWall(b, L.door.x - 1.1, L.door.x + 0.8)).length, 0, 'none round the door')
    assert.equal(bulbs.filter((b) => onWall(b, L.bay.x - L.bay.width / 2 - 0.3, L.bay.x + L.bay.width / 2 + 0.3)).length, 0, 'none round the bay window')
    assert.equal(bulbs.filter((b) => onWall(b, L.tripleWindow.x - 1.7, L.tripleWindow.x + 1.7)).length, 0, 'none round the triple window')
    assert.ok(near([L.maple[0], 3, L.maple[2]], 4.5) >= 40, 'her maple')
    assert.ok(near([-4, 0.5, front + 0.6], 2.2) >= 20, 'the bushes under the triple window')
    assert.ok(near([L.yardSign.x, L.yardSign.bottom + L.yardSign.height / 2, L.yardSign.z], 2.2) >= 25, 'round the yard sign')
  })

  void it('stay on the yard sign’s front, never behind its board', () => {
    const board = yard.lettering?.board
    assert.ok(board !== undefined)
    const facing = [Math.sin(board.turn), Math.cos(board.turn)]
    const onSign = bulbs.filter((b) => Math.hypot(b.at[0] - board.center[0], b.at[2] - board.center[2]) < board.width / 2 + 0.3 && Math.abs(b.at[1] - board.center[1]) < board.height / 2 + 0.3)
    assert.ok(onSign.length > 0)
    for (const b of onSign) {
      const ahead = (b.at[0] - board.center[0]) * (facing[0] ?? 0) + (b.at[2] - board.center[2]) * (facing[1] ?? 0)
      assert.ok(ahead > 0.04, `bulb ${ahead.toFixed(3)} in front of the board`)
    }
  })
})

void describe('LightString', () => {
  void it('lays a straight run with both ends, and a closed loop without repeating its start', () => {
    const run = new LightString(1)
    run.line([0, 0, 0], [1, 0, 0], 0.25)
    assert.equal(run.size, 5)
    const loop = new LightString(1)
    loop.loop([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], 0.5)
    assert.equal(loop.size, 8)
  })

  void it('is the same for the same seed', () => {
    assert.deepStrictEqual(buildYard(1).lights, buildYard(1).lights)
  })
})
