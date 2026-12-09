/**
 * Tykes World T1.3: hours and the Open sign. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { OPEN_FROM, OPEN_TO, openStateAt, type HoursEvent } from '../src/world/hours.ts'
import type { EasternNow } from '../src/world/types.ts'

const TUESDAY = '2026-12-08'
const at = (date: string, hhmm: string, weekday: EasternNow['weekday'] = 2): EasternNow => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return { date, minutes: h * 60 + m, weekday }
}

void describe('openStateAt', () => {
  void it('uses the agreed hours (decision D3)', () => {
    assert.equal(OPEN_FROM, '08:00')
    assert.equal(OPEN_TO, '17:30')
  })

  void it('is open in hours and shut either side of them', () => {
    assert.equal(openStateAt(at(TUESDAY, '10:00'), []), 'open')
    assert.equal(openStateAt(at(TUESDAY, '07:59'), []), 'before_hours')
    assert.equal(openStateAt(at(TUESDAY, '08:00'), []), 'open')
    assert.equal(openStateAt(at(TUESDAY, '17:29'), []), 'open')
    assert.equal(openStateAt(at(TUESDAY, '17:30'), []), 'after_hours')
  })

  void it('is closed on a closure day, single or a range including its last day', () => {
    const single: HoursEvent = { kind: 'closure', startsOn: TUESDAY }
    assert.equal(openStateAt(at(TUESDAY, '10:00'), [single]), 'closed')
    const range: HoursEvent = { kind: 'closure', startsOn: '2026-12-07', endsOn: TUESDAY }
    assert.equal(openStateAt(at(TUESDAY, '10:00'), [range]), 'closed')
    assert.equal(openStateAt(at('2026-12-09', '10:00', 3), [range]), 'open')
  })

  void it('closes early from the early-close time', () => {
    const early: HoursEvent = { kind: 'early_close', startsOn: TUESDAY, closesAt: '12:00' }
    assert.equal(openStateAt(at(TUESDAY, '11:59'), [early]), 'open')
    assert.equal(openStateAt(at(TUESDAY, '12:00'), [early]), 'early_close')
    assert.equal(openStateAt(at(TUESDAY, '18:00'), [early]), 'after_hours')
  })

  void it('reads a database time with seconds and takes the earliest early close', () => {
    const events: HoursEvent[] = [
      { kind: 'early_close', startsOn: TUESDAY, closesAt: '15:00:00' },
      { kind: 'early_close', startsOn: TUESDAY, closesAt: '13:00' },
    ]
    assert.equal(openStateAt(at(TUESDAY, '13:30'), events), 'early_close')
  })

  void it('ignores a closure on another day and events of other kinds', () => {
    assert.equal(openStateAt(at(TUESDAY, '10:00'), [{ kind: 'closure', startsOn: '2026-12-25' }]), 'open')
    const others: HoursEvent[] = [
      { kind: 'activity', startsOn: TUESDAY },
      { kind: 'reminder', startsOn: TUESDAY },
      { kind: 'schedule_exception', startsOn: TUESDAY },
      { kind: 'early_close', startsOn: TUESDAY },
    ]
    assert.equal(openStateAt(at(TUESDAY, '16:00'), others), 'open')
  })

  void it('treats weekends as ordinary days', () => {
    assert.equal(openStateAt(at('2026-12-12', '10:00', 6), []), 'open')
  })
})
