import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { yardCamera } from '../src/world/camera.ts'
import { transformPoint, viewProjectionFor } from '../src/world/matrix.ts'
import { chalkDay, discovery, journeyCamera } from '../src/world/candidate/journey.ts'
import { YARD_LAYOUT } from '../src/world/scenes/yard.ts'
import { easternNow } from '../src/world/clock.ts'

void describe('Phase 7 walk', () => {
  void it('keeps both signs within portrait bounds and preserves the approach in both directions', () => {
    for (const aspect of [390 / 844, 375 / 812, 430 / 932]) {
      const view = viewProjectionFor(journeyCamera(0, true), aspect)
      for (const sign of [YARD_LAYOUT.yardSign, YARD_LAYOUT.builderSign]) {
        for (const side of [-1, 1]) {
          const [x, y, , w] = transformPoint(view, [sign.x + side * sign.width / 2, sign.bottom, sign.z])
          assert.ok(w > 0 && Math.abs(x / w) < 0.98 && Math.abs(y / w) < 0.95)
        }
      }
    }
    for (const p of [0, 0.24, 0.32, 0.52, 0.79, 1, 0.79, 0.52, 0.32, 0.24, 0]) {
      assert.deepEqual(journeyCamera(p, false), yardCamera(p))
      if (p >= 0.32) assert.deepEqual(journeyCamera(p, true), yardCamera(p))
      assert.deepEqual(journeyCamera(p, true).eye, yardCamera(p).eye)
    }
  })

  void it('ages through Sunday and rotates at Eastern Monday midnight across DST', () => {
    for (const midnight of ['2026-03-09T04:00:00Z', '2026-11-02T05:00:00Z']) {
      const monday = chalkDay(easternNow(new Date(midnight)).date)
      const sunday = chalkDay(easternNow(new Date(Date.parse(midnight) - 1)).date)
      assert.equal(sunday.age, 6)
      assert.equal(monday.age, 0)
      assert.equal(monday.week, sunday.week + 1)
    }
    const start = chalkDay('2026-07-13')
    for (let age = 0; age < 7; age++) {
      assert.deepEqual(chalkDay('2026-07-' + (13 + age)), { week: start.week, age })
    }
  })

  void it('leaves quiet gaps, longer rests on mid, and no events on low or reduced motion', () => {
    for (const t of [0, 3, 7, 14, 15, 18, 25, 30]) assert.equal(discovery(t, 'high', false), 0)
    assert.equal(discovery(5, 'high', false), 1)
    assert.equal(discovery(16.5, 'high', false), -1)
    assert.equal(discovery(35, 'high', false), 1)
    assert.equal(discovery(35, 'mid', false), 0)
    assert.equal(discovery(50, 'mid', false), 1)
    for (let t = 0; t < 90; t += 0.25) {
      assert.equal(discovery(t, 'low', false), 0)
      assert.equal(discovery(t, 'high', true), 0)
    }
  })
})
