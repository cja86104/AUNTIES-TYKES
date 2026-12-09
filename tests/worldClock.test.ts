/**
 * Tykes World T1.1: the Eastern clock. Run with `npm test`. These must pass
 * whatever zone the machine is in, e.g. `TZ=Asia/Tokyo npm test`.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { DAYCARE_TIME_ZONE, easternNow, hhmmToMinutes } from '../src/world/clock.ts'

void describe('easternNow', () => {
  void it('reads a Saturday evening in November', () => {
    assert.deepStrictEqual(easternNow(new Date('2026-11-21T23:30:00Z')), { date: '2026-11-21', minutes: 1110, weekday: 6 })
  })

  void it('jumps an hour when the clocks spring forward (2026-03-08)', () => {
    assert.equal(easternNow(new Date('2026-03-08T06:59:00Z')).minutes, 119)
    assert.equal(easternNow(new Date('2026-03-08T07:00:00Z')).minutes, 180)
  })

  void it('repeats an hour when the clocks fall back (2026-11-01)', () => {
    assert.equal(easternNow(new Date('2026-11-01T05:59:00Z')).minutes, 119)
    assert.equal(easternNow(new Date('2026-11-01T06:00:00Z')).minutes, 60)
  })

  void it('keeps the Eastern date when UTC has already moved to the next day', () => {
    assert.equal(easternNow(new Date('2026-12-31T23:59:00Z')).date, '2026-12-31')
    assert.deepStrictEqual(easternNow(new Date('2027-01-01T03:00:00Z')), { date: '2026-12-31', minutes: 1320, weekday: 4 })
  })

  void it('uses the same zone as the rest of the app and Ro', () => {
    for (const file of ['src/lib/helpers.ts', 'api/_lib/ai/clock.ts']) {
      assert.match(readFileSync(file, 'utf8'), new RegExp(`DAYCARE_TIME_ZONE = '${DAYCARE_TIME_ZONE}'`), file)
    }
  })
})

void describe('hhmmToMinutes', () => {
  void it('converts HH:mm', () => {
    assert.equal(hhmmToMinutes('17:30'), 1050)
    assert.equal(hhmmToMinutes('00:00'), 0)
    assert.equal(hhmmToMinutes('23:59'), 1439)
  })

  void it('refuses anything that is not a real time', () => {
    for (const bad of ['25:00', 'abc', '9:00', '12:60', '']) {
      assert.throws(() => hhmmToMinutes(bad), RangeError, bad)
    }
  })
})
