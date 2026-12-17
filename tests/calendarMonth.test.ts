import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { entriesOnDay, monthWeeks, shiftMonth } from '../src/lib/calendarMonth.ts'

void describe('monthWeeks', () => {
  void it('lays December 2026 out Sunday-first, with blanks outside the month', () => {
    const weeks = monthWeeks('2026-12')
    assert.equal(weeks.length, 5)
    assert.deepEqual(weeks[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
    assert.deepEqual(weeks[4], ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null])
  })
  void it('adds no empty week when the month starts on Sunday and ends on Saturday', () => {
    const weeks = monthWeeks('2026-02')
    assert.equal(weeks.length, 4)
    assert.equal(weeks.flat().includes(null), false)
    assert.equal(weeks[0]?.[0], '2026-02-01')
    assert.equal(weeks[3]?.[6], '2026-02-28')
  })
  void it('includes Feb 29 in a leap year', () => {
    assert.ok(monthWeeks('2028-02').flat().includes('2028-02-29'))
    assert.equal(monthWeeks('2027-02').flat().includes('2027-02-29'), false)
  })
  void it('runs six weeks when the month needs them', () => {
    assert.equal(monthWeeks('2026-08').length, 6)
  })
})

void describe('shiftMonth', () => {
  void it('steps back over a year boundary', () => assert.equal(shiftMonth('2027-01', -1), '2026-12'))
  void it('steps forward over a year boundary', () => assert.equal(shiftMonth('2026-12', 1), '2027-01'))
  void it('steps within a year', () => assert.equal(shiftMonth('2026-05', 2), '2026-07'))
})

void describe('entriesOnDay', () => {
  const span = { id: 'span', date: '2026-11-30', endsOn: '2026-12-02' }
  const single = { id: 'one', date: '2026-12-02' }
  void it('marks every day a multi-day entry covers, even from the month before', () => {
    assert.deepEqual(entriesOnDay([span, single], '2026-12-02').map((e) => e.id), ['span', 'one'])
    assert.deepEqual(entriesOnDay([span, single], '2026-12-01').map((e) => e.id), ['span'])
  })
  void it('stops after the last day', () => {
    assert.deepEqual(entriesOnDay([span, single], '2026-12-03'), [])
  })
  void it('treats an empty end date as a single day, not as never', () => {
    assert.deepEqual(entriesOnDay([{ id: 'blank', date: '2026-12-02', endsOn: '' }], '2026-12-02').map((e) => e.id), ['blank'])
  })
  void it('puts a single-day entry only on its own date', () => {
    assert.deepEqual(entriesOnDay([single], '2026-12-01'), [])
  })
})
