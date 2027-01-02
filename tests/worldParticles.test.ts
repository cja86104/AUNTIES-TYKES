/**
 * Tykes World T2.3: particles. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PARTICLE_BUDGET, PARTICLE_STRIDE, particleCounts, particleLayout, PARTICLE_KINDS } from '../src/world/particles.ts'
import { seasonOn } from '../src/world/season.ts'
import { skyAt } from '../src/world/sky.ts'
import type { Tier } from '../src/world/types.ts'

const at = (date: string, minutes: number) => {
  const season = seasonOn(date)
  return { season, sky: skyAt({ date, minutes, weekday: 2 }, season, 'open') }
}
const TIERS: Tier[] = ['low', 'mid', 'high']

void describe('particleCounts', () => {
  void it('late November: falling leaves, no petals, no snow', () => {
    const { season, sky } = at('2026-11-21', 720)
    const c = particleCounts(season, sky, 'high')
    assert.ok(c.leaf > 0)
    assert.equal(c.petal, 0)
    assert.equal(c.snow, 0)
  })

  void it('mid January: no calendar-driven flakes and no leaves', () => {
    const { season, sky } = at('2027-01-15', 720)
    const c = particleCounts(season, sky, 'high')
    assert.equal(c.snow, 0)
    assert.equal(c.leaf, 0)
  })

  void it('late April: petals', () => {
    const { season, sky } = at('2027-04-25', 720)
    assert.ok(particleCounts(season, sky, 'high').petal > 0)
  })

  void it('fireflies only on a summer night', () => {
    const night = at('2027-07-10', 22 * 60)
    const noon = at('2027-07-10', 12 * 60)
    const autumnNight = at('2026-10-10', 22 * 60)
    assert.ok(particleCounts(night.season, night.sky, 'high').firefly > 0)
    assert.equal(particleCounts(noon.season, noon.sky, 'high').firefly, 0)
    assert.equal(particleCounts(autumnNight.season, autumnNight.sky, 'high').firefly, 0)
  })

  void it('never goes over the tier budget, any day, any hour', () => {
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 86_400_000 * 5) {
      const date = new Date(t).toISOString().slice(0, 10)
      for (const minutes of [0, 360, 720, 1080, 1320]) {
        const { season, sky } = at(date, minutes)
        for (const tier of TIERS) {
          const c = particleCounts(season, sky, tier)
          const total = PARTICLE_KINDS.reduce((n, kind) => n + c[kind], 0)
          assert.ok(total <= PARTICLE_BUDGET[tier], `${date} ${minutes} ${tier}: ${total}`)
          for (const kind of PARTICLE_KINDS) assert.ok(Number.isInteger(c[kind]) && c[kind] >= 0)
        }
      }
    }
  })
})

void describe('particleLayout', () => {
  const bounds = { min: [-5, 0, -4], max: [5, 6, 4] } as const

  void it('is deterministic per seed', () => {
    assert.deepStrictEqual(particleLayout('leaf', 50, 7, bounds), particleLayout('leaf', 50, 7, bounds))
    assert.notDeepStrictEqual(particleLayout('leaf', 50, 7, bounds), particleLayout('leaf', 50, 8, bounds))
  })

  void it('puts every particle inside the bounds, with sane phase, speed, size and color', () => {
    for (const kind of PARTICLE_KINDS) {
      const data = particleLayout(kind, 40, 3, bounds)
      assert.equal(data.length, 40 * PARTICLE_STRIDE)
      for (let i = 0; i < 40; i += 1) {
        const o = i * PARTICLE_STRIDE
        for (let axis = 0; axis < 3; axis += 1) {
          const v = data[o + axis] ?? NaN
          assert.ok(v >= (bounds.min[axis] ?? 0) && v <= (bounds.max[axis] ?? 0), `${kind} ${i} axis ${axis}`)
        }
        const [phase, speed, size, color] = [data[o + 3] ?? -1, data[o + 4] ?? -1, data[o + 5] ?? -1, data[o + 6] ?? -1]
        assert.ok(phase >= 0 && phase < 1)
        assert.ok(speed > 0)
        assert.ok(size > 0)
        assert.ok([0, 1, 2].includes(color))
      }
    }
  })

  void it('gives nothing for a count of 0', () => {
    assert.equal(particleLayout('snow', 0, 1, bounds).length, 0)
  })
})
