/**
 * Tykes World T1.4: the sun, the sky and the light. Run with `npm test`.
 *
 * Reference sun times for Camp Hill, PA, local clock time, captured
 * 2026-12-04 from https://sunrise-sunset.org/us/camp-hill-pa/2026/{3,6,12}
 * (NOAA's own calculator runs only in a browser):
 *   2026-03-20  sunrise 7:10:57 am  sunset 7:19:49 pm  (EDT)
 *   2026-06-21  sunrise 5:38:15 am  sunset 8:40:50 pm  (EDT)
 *   2026-12-21  sunrise 7:26:46 am  sunset 4:44:58 pm  (EST)
 * Coordinates: 40.241089, -76.926202 (Wikipedia, "Camp Hill, Pennsylvania").
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openStateAt } from '../src/world/hours.ts'
import { seasonOn } from '../src/world/season.ts'
import { CAMP_HILL, skyAt, solarTimes } from '../src/world/sky.ts'
import type { EasternNow, SkyState } from '../src/world/types.ts'

const now = (date: string, minutes: number): EasternNow => ({ date, minutes, weekday: 2 })
const clock = (h: number, m: number, s = 0) => h * 60 + m + s / 60

void describe('solarTimes', () => {
  void it('uses Camp Hill', () => {
    assert.deepStrictEqual(CAMP_HILL, { lat: 40.241089, lon: -76.926202 })
  })

  const references: [string, number, number][] = [
    ['2026-03-20', clock(7, 10, 57), clock(19, 19, 49)],
    ['2026-06-21', clock(5, 38, 15), clock(20, 40, 50)],
    ['2026-12-21', clock(7, 26, 46), clock(16, 44, 58)],
  ]
  for (const [date, sunrise, sunset] of references) {
    void it(`matches the reference sunrise and sunset on ${date} within 6 minutes`, () => {
      const times = solarTimes(date)
      assert.ok(Math.abs(times.sunrise - sunrise) <= 6, `sunrise ${times.sunrise} vs ${sunrise}`)
      assert.ok(Math.abs(times.sunset - sunset) <= 6, `sunset ${times.sunset} vs ${sunset}`)
      assert.ok(times.sunrise < times.solarNoon && times.solarNoon < times.sunset)
    })
  }
})

const keysOf = (sky: SkyState): number[] => [
  ...sky.top, ...sky.horizon, ...sky.fog, ...sky.sunDir, ...sky.sunColor, ...sky.ambient,
  sky.sunIntensity, sky.ambientIntensity, sky.stars, sky.windowGlow,
]

void describe('skyAt', () => {
  const date = '2026-11-21'
  const season = seasonOn(date)

  void it('is brightest at solar noon, with the sun well up', () => {
    const noon = Math.round(solarTimes(date).solarNoon)
    const atNoon = skyAt(now(date, noon), season, 'open')
    for (let m = 0; m < 1440; m += 1) {
      assert.ok(skyAt(now(date, m), season, 'open').sunIntensity <= atNoon.sunIntensity + 1e-9, `minute ${m}`)
    }
    assert.ok(atNoon.sunDir[1] > 0.3, `sun height ${atNoon.sunDir[1]}`)
  })

  void it('is a starry night at 03:00 but never black', () => {
    const night = skyAt(now(date, clock(3, 0)), season, 'before_hours')
    assert.equal(night.stars, 1)
    assert.equal(night.sunIntensity, 0)
    assert.ok(night.ambientIntensity >= 0.2)
  })

  void it('lights the windows in hours and dims them on a closure', () => {
    assert.ok(skyAt(now(date, clock(10, 0)), season, 'open').windowGlow >= 0.9)
    assert.ok(skyAt(now(date, clock(10, 0)), season, 'closed').windowGlow <= 0.2)
    assert.ok(skyAt(now(date, clock(12, 30)), season, 'early_close').windowGlow <= 0.2)
    const before = skyAt(now(date, clock(7, 30)), season, 'before_hours').windowGlow
    const after = skyAt(now(date, clock(8, 30)), season, 'open').windowGlow
    assert.ok(before < 0.9 && after >= 0.9, `ramps around opening: ${before} → ${after}`)
  })

  for (const day of ['2026-06-21', '2026-11-21', '2026-12-21']) {
    void it(`changes smoothly, minute by minute, on ${day}`, () => {
      const s = seasonOn(day)
      let previous = keysOf(skyAt(now(day, 0), s, openStateAt(now(day, 0), [])))
      for (let m = 1; m < 1440; m += 1) {
        const current = keysOf(skyAt(now(day, m), s, openStateAt(now(day, m), [])))
        current.forEach((value, i) => {
          assert.ok(Math.abs(value - (previous[i] ?? value)) <= 0.02, `${day} minute ${m} component ${i}: ${previous[i]} → ${value}`)
        })
        previous = current
      }
    })
  }

  void it('glows warm at the horizon before a late winter sunrise', () => {
    const day = '2026-12-21'
    const s = seasonOn(day)
    const dawn = skyAt(now(day, clock(6, 30)), s, 'before_hours').horizon
    const noon = skyAt(now(day, clock(12, 0)), s, 'open').horizon
    assert.ok(dawn[0] > dawn[2], `dawn red ${dawn[0]} vs blue ${dawn[2]}`)
    assert.ok(dawn[0] - dawn[2] > noon[0] - noon[2])
  })

  void it('is deterministic', () => {
    assert.deepStrictEqual(skyAt(now(date, 777), season, 'open'), skyAt(now(date, 777), season, 'open'))
  })
})
