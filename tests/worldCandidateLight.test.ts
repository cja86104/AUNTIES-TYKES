/**
 * The Yard upgrade's light (blueprint Phase 2): the shadow map sees the whole
 * front yard at every hour of the year, is redrawn only when something moved,
 * fades out at the horizon, and its shaders still fit the live ones they are
 * made from. The picture itself is checked in e2e/candidate.spec.ts.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { LIT_FRAGMENT, LIT_VERTEX, SHADOW_VERTEX } from '../src/world/candidate/shaders.ts'
import { CASTERS, RECEIVERS, shadowMatrix, shadowStale, shadowStrength, sunOf } from '../src/world/candidate/shadow.ts'
import { CANDIDATE_TAG } from '../src/world/candidate/tags.ts'
import { TAG } from '../src/world/geometry.ts'
import { transformPoint } from '../src/world/matrix.ts'
import { packRenderState } from '../src/world/renderState.ts'
import { YARD_LAYOUT } from '../src/world/scenes/yard.ts'
import { seasonOn } from '../src/world/season.ts'
import { skyAt } from '../src/world/sky.ts'
import type { Vec3 } from '../src/world/types.ts'

const packed = (date: string, minutes: number, flags: Record<string, number> = {}): Float32Array => {
  const season = seasonOn(date)
  return packRenderState({ sky: skyAt({ date, minutes, weekday: 1 }, season, 'open'), season, open: 'open', flags })
}

const corners = (box: { min: Vec3; max: Vec3 }): Vec3[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]] as const)

const DAYS = ['2026-01-15', '2026-03-20', '2026-06-21', '2026-07-15', '2026-10-15', '2026-12-21'] as const
/** Every quarter hour of six days when shadows show. */
const suns = (): Vec3[] =>
  DAYS.flatMap((date) => Array.from({ length: 96 }, (_, i) => sunOf(packed(date, i * 15)))).filter((sun) => shadowStrength(sun) > 0)

void describe('the shadow map', () => {
  void it('holds the whole front yard and every caster behind it, at every hour', () => {
    const all = suns()
    assert.ok(all.length > 200)
    for (const sun of all) {
      const matrix = shadowMatrix(sun)
      for (const corner of corners(RECEIVERS)) {
        const [x, y, z, w] = transformPoint(matrix, corner)
        assert.ok(Math.abs(w - 1) < 1e-6)
        for (const value of [x, y, z]) assert.ok(Math.abs(value) <= 1.0001, `receiver at ${value}`)
      }
      for (const corner of corners(CASTERS)) assert.ok(Math.abs(transformPoint(matrix, corner)[2]) <= 1.0001)
    }
  })

  void it('puts whatever is nearer the sun in front', () => {
    for (const sun of suns()) {
      const matrix = shadowMatrix(sun)
      const door: Vec3 = [YARD_LAYOUT.door.x, 1, 3.7]
      const above: Vec3 = [door[0] + sun[0], door[1] + sun[1], door[2] + sun[2]]
      const [a, b] = [transformPoint(matrix, door), transformPoint(matrix, above)]
      assert.ok(b[2] < a[2])
      // Along the sun's own line the two land on the same texel.
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5)
    }
  })

  void it('works with the sun straight overhead', () => {
    assert.ok(shadowMatrix([0, 1, 0]).every(Number.isFinite))
  })

  void it('fades out at the horizon and is gone at night', () => {
    assert.equal(shadowStrength(sunOf(packed('2026-07-15', 1270))), 0)
    assert.equal(shadowStrength(sunOf(packed('2026-07-15', 780))), 1)
    let last = 0
    for (let y = 0; y <= 0.2; y += 0.002) {
      const now = shadowStrength([Math.sqrt(1 - y * y), y, 0])
      assert.ok(now >= last && now - last < 0.05)
      last = now
    }
  })
})

void describe('when the shadow map is redrawn', () => {
  const noon = packed('2026-07-15', 780)

  void it('is not, while nothing has moved', () => {
    assert.equal(shadowStale(noon, packed('2026-07-15', 780)), false)
    // The lamp, the windows and the snow cast nothing new.
    assert.equal(shadowStale(noon, packed('2026-07-15', 780, { lamp: 1, papers: 1 })), false)
  })

  void it('is, for the first frame, the sun, the door, the mailbox flag and the leaves', () => {
    assert.equal(shadowStale(null, noon), true)
    assert.equal(shadowStale(noon, packed('2026-07-15', 781)), true)
    assert.equal(shadowStale(noon, packed('2026-07-15', 780, { door: 0.1 })), true)
    assert.equal(shadowStale(noon, packed('2026-07-15', 780, { mailboxFlag: 1 })), true)
    const thin = noon.slice()
    thin[23] = 0.9
    assert.equal(shadowStale(noon, thin), true)
  })
})

void describe('the shaders', () => {
  void it('swing the door metal with the door, in the picture and in its shadow', () => {
    for (const source of [LIT_VERTEX, SHADOW_VERTEX]) assert.ok(source.includes(`abs(aTag - ${CANDIDATE_TAG.doorMetal}.0)`))
  })

  void it('leave no shade painted on the door: only the real awning shades it', () => {
    assert.ok(!LIT_FRAGMENT.includes('smoothstep(1.45, 2.25'))
  })

  void it('add roles without moving a live one', () => {
    for (const [name, value] of Object.entries(TAG)) assert.equal(CANDIDATE_TAG[name as keyof typeof TAG], value)
    assert.equal(new Set(Object.values(CANDIDATE_TAG)).size, Object.keys(CANDIDATE_TAG).length)
  })

  void it('are the only place the live renderer can be swapped, and only in development', () => {
    const host = readFileSync('src/world/WorldHost.ts', 'utf8')
    const uses = host.split('\n').filter((line) => line.includes('devRenderer()'))
    assert.equal(uses.length, 2)
    for (const line of uses) assert.ok(line.includes('import.meta.env.DEV && devRenderer()'), line)
    const setters = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map((path) => path.replaceAll('\\', '/'))
      .filter((path) => /\.tsx?$/.test(path) && readFileSync(join('src', path), 'utf8').includes('setDevRenderer('))
      .sort()
    assert.deepStrictEqual(setters, ['world/devRenderer.ts', 'world/lab/WorldLab.tsx'])
  })
})
