/**
 * Tykes World T1.2: the season engine. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { seasonOn } from '../src/world/season.ts'

const near = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) <= 0.001, `${label}: ${actual} is not ${expected}`)

void describe('seasonOn', () => {
  void it('late November: autumn, turned, thinning, no snow', () => {
    const s = seasonOn('2026-11-21')
    assert.equal(s.name, 'autumn')
    near(s.turn, 1, 'turn')
    near(s.leaf, 0.2703, 'leaf')
    near(s.snow, 0, 'snow')
    near(s.blossom, 0, 'blossom')
  })

  void it('mid October: full canopy, fully turned', () => {
    const s = seasonOn('2026-10-20')
    near(s.leaf, 1, 'leaf')
    near(s.turn, 1, 'turn')
  })

  void it('the turn ramps from 09-22 to 10-15', () => {
    near(seasonOn('2026-09-22').turn, 0, '09-22')
    near(seasonOn('2026-10-03').turn, 11 / 23, '10-03')
  })

  void it('snow settles in December and melts by mid March', () => {
    near(seasonOn('2026-12-11').snow, 0.5, '12-11')
    const solstice = seasonOn('2026-12-21')
    assert.equal(solstice.name, 'winter')
    near(solstice.snow, 1, '12-21')
    near(seasonOn('2027-02-15').snow, 1, '02-15')
    near(seasonOn('2027-03-01').snow, 0.5, '03-01')
    near(seasonOn('2027-03-15').snow, 0, '03-15')
  })

  void it('spring: leaves return and the tree blossoms', () => {
    const s = seasonOn('2027-04-25')
    near(s.leaf, 0.5, 'leaf')
    near(s.blossom, 1, 'blossom')
    near(seasonOn('2027-04-17').blossom, 7 / 15, 'blossom 04-17')
  })

  void it('names the season by its start date', () => {
    assert.equal(seasonOn('2027-03-19').name, 'winter')
    assert.equal(seasonOn('2027-03-20').name, 'spring')
    assert.equal(seasonOn('2027-06-21').name, 'summer')
    assert.equal(seasonOn('2027-09-22').name, 'autumn')
    assert.equal(seasonOn('2027-12-21').name, 'winter')
  })

  void it('handles a leap day and refuses a date that does not exist', () => {
    assert.doesNotThrow(() => seasonOn('2028-02-29'))
    for (const bad of ['2026-13-40', '2027-02-29', 'not a date', '2026-1-5']) {
      assert.throws(() => seasonOn(bad), RangeError, bad)
    }
  })

  void it('stays within 0..1 and never jumps more than 0.1 in a day, 2026 to 2029', () => {
    const keys = ['leaf', 'turn', 'snow', 'blossom'] as const
    let previous = seasonOn('2026-01-01')
    for (let t = Date.UTC(2026, 0, 2); t <= Date.UTC(2029, 11, 31); t += 86_400_000) {
      const date = new Date(t).toISOString().slice(0, 10)
      const s = seasonOn(date)
      for (const key of keys) {
        assert.ok(s[key] >= 0 && s[key] <= 1, `${date} ${key} out of range: ${s[key]}`)
        assert.ok(Math.abs(s[key] - previous[key]) <= 0.1 + 1e-9, `${date} ${key} jumped from ${previous[key]} to ${s[key]}`)
      }
      previous = s
    }
  })
})
