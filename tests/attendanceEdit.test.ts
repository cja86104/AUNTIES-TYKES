/**
 * Attendance editing rules. Run with `npm test`. `describe()` and `it()` return
 * promises the runner awaits itself; `void` marks each as deliberately not
 * awaited here.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AttendanceStatus } from '../src/types.ts'
import {
  canSaveDay,
  diffDay,
  problemMessage,
  summarizeDay,
  validateVisits,
  type EditContext,
  type VisitDraft,
} from '../src/lib/attendanceEdit.ts'

const v = (id: string, checkIn: string, checkOut: string | null): VisitDraft => ({ id, checkIn, checkOut })
const PAST: EditContext = { date: '2026-11-20', today: '2026-11-21', nowHHmm: '14:30' }
const TODAY: EditContext = { date: '2026-11-21', today: '2026-11-21', nowHHmm: '14:30' }
const codes = (problems: { code: string }[]) => problems.map((p) => p.code)

void describe('validateVisits', () => {
  void it('accepts one closed visit and a split day', () => {
    assert.deepStrictEqual(validateVisits([v('a', '09:00', '15:00')], [], PAST), [])
    assert.deepStrictEqual(validateVisits([v('a', '07:00', '09:00'), v('b', '15:00', '18:00')], [], PAST), [])
  })

  void it('refuses a time that is not 24-hour HH:mm', () => {
    for (const bad of ['9:00', '24:00', '12:60', '']) {
      assert.deepStrictEqual(validateVisits([v('a', bad, null)], [], PAST), [{ code: 'bad-time', visitId: 'a' }])
    }
    assert.deepStrictEqual(validateVisits([v('a', '09:00', '5pm')], [], PAST), [{ code: 'bad-time', visitId: 'a' }])
  })

  void it('reads Postgres HH:mm:ss times as HH:mm', () => {
    assert.deepStrictEqual(validateVisits([v('a', '09:00:00', '15:00:00')], [v('a', '09:00:00', '15:00:00')], PAST), [])
  })

  void it('refuses a changed visit whose out is not after its in', () => {
    assert.deepStrictEqual(codes(validateVisits([v('a', '10:00', '10:00')], [], PAST)), ['out-not-after-in'])
    assert.deepStrictEqual(codes(validateVisits([v('a', '10:00', '09:00')], [], PAST)), ['out-not-after-in'])
  })

  void it('lets an old equal-minute visit stand while a different visit is fixed', () => {
    const before = [v('quick', '10:00', '10:00'), v('late', '15:00', null)]
    const after = [v('quick', '10:00', '10:00'), v('late', '15:00', '17:42')]
    assert.deepStrictEqual(validateVisits(after, before, PAST), [])
  })

  void it('refuses overlapping visits but allows ones that touch', () => {
    assert.deepStrictEqual(codes(validateVisits([v('a', '07:00', '10:00'), v('b', '09:30', '12:00')], [], PAST)), ['overlap'])
    assert.deepStrictEqual(validateVisits([v('a', '07:00', '09:00'), v('b', '09:00', '12:00')], [], PAST), [])
  })

  void it('refuses two open visits and an open visit that is not last', () => {
    assert.ok(codes(validateVisits([v('a', '07:00', null), v('b', '08:00', null)], [], TODAY)).includes('two-open'))
    assert.ok(codes(validateVisits([v('a', '07:00', null), v('b', '12:00', '13:00')], [], TODAY)).includes('open-not-last'))
  })

  void it('refuses opening a visit on a past day, but not viewing one that was already open', () => {
    assert.deepStrictEqual(codes(validateVisits([v('a', '09:00', null)], [], PAST)), ['open-on-past-day'])
    assert.deepStrictEqual(validateVisits([v('a', '09:00', null)], [v('a', '09:00', null)], PAST), [])
  })

  void it('refuses a time later than now on today only', () => {
    assert.deepStrictEqual(codes(validateVisits([v('a', '09:00', '14:31')], [], TODAY)), ['future-time'])
    assert.deepStrictEqual(validateVisits([v('a', '09:00', '14:30')], [], TODAY), [])
    assert.deepStrictEqual(validateVisits([v('a', '09:00', '23:59')], [], PAST), [])
  })

  void it('refuses any future date with a single problem', () => {
    const future: EditContext = { date: '2026-11-22', today: '2026-11-21', nowHHmm: '14:30' }
    assert.deepStrictEqual(validateVisits([v('a', '09:00', '10:00')], [], future), [{ code: 'future-date', visitId: null }])
  })
})

void describe('summarizeDay', () => {
  void it('summarizes a closed split day', () => {
    assert.deepStrictEqual(summarizeDay([v('a', '07:00', '09:00'), v('b', '15:00', '18:00')], 'absent'), {
      checkIn: '07:00',
      checkOut: '18:00',
      status: 'checked-out',
    })
  })

  void it('is present with no check-out while a visit is open', () => {
    assert.deepStrictEqual(summarizeDay([v('a', '07:00', '09:00'), v('b', '15:00', null)], 'absent'), {
      checkIn: '07:00',
      checkOut: null,
      status: 'present',
    })
  })

  void it('takes the status asked for when there are no visits', () => {
    assert.deepStrictEqual(summarizeDay([], 'absent'), { checkIn: null, checkOut: null, status: 'absent' })
    assert.deepStrictEqual(summarizeDay([], 'expected'), { checkIn: null, checkOut: null, status: 'expected' })
  })

  void it('does not depend on the order the visits are given in', () => {
    const summary = summarizeDay([v('b', '15:00', '18:00'), v('a', '07:00', '09:00')], 'absent')
    assert.equal(summary.checkIn, '07:00')
    assert.equal(summary.checkOut, '18:00')
  })
})

void describe('diffDay', () => {
  const day = (visits: VisitDraft[], status: AttendanceStatus | null) => ({ visits, status })
  const to = (visits: VisitDraft[], status: AttendanceStatus) => ({ visits, status })

  void it('is empty when nothing changed', () => {
    assert.deepStrictEqual(diffDay(day([v('a', '09:00', '15:00')], 'checked-out'), to([v('a', '09:00', '15:00')], 'checked-out')), [])
    assert.deepStrictEqual(diffDay(day([], null), to([], 'expected')), [])
  })

  void it('records a missing check-out being added as a time change', () => {
    assert.deepStrictEqual(diffDay(day([v('a', '09:00', null)], 'present'), to([v('a', '09:00', '17:42')], 'checked-out')), [
      {
        kind: 'time_changed',
        visitId: 'a',
        beforeIn: '09:00',
        beforeOut: null,
        afterIn: '09:00',
        afterOut: '17:42',
        beforeStatus: null,
        afterStatus: null,
      },
    ])
  })

  void it('records an added visit and a removed visit', () => {
    const added = diffDay(day([v('a', '09:00', '12:00')], 'checked-out'), to([v('a', '09:00', '12:00'), v('b', '15:00', '17:00')], 'checked-out'))
    assert.equal(added.length, 1)
    assert.equal(added[0]?.kind, 'visit_added')
    assert.equal(added[0]?.beforeIn, null)
    assert.equal(added[0]?.afterIn, '15:00')
    const removed = diffDay(day([v('a', '09:00', '12:00'), v('b', '15:00', '17:00')], 'checked-out'), to([v('a', '09:00', '12:00')], 'checked-out'))
    assert.equal(removed.length, 1)
    assert.equal(removed[0]?.kind, 'visit_removed')
    assert.equal(removed[0]?.beforeOut, '17:00')
    assert.equal(removed[0]?.afterIn, null)
  })

  void it('gives one entry per changed visit', () => {
    const entries = diffDay(day([v('a', '09:00', '12:00'), v('b', '15:00', '17:00')], 'checked-out'), to([v('a', '08:50', '12:00'), v('b', '15:00', '17:30')], 'checked-out'))
    assert.deepStrictEqual(entries.map((e) => [e.kind, e.visitId]), [['time_changed', 'a'], ['time_changed', 'b']])
  })

  void it('records a status change only when no visit changed', () => {
    const entries = diffDay(day([], 'absent'), to([], 'expected'))
    assert.deepStrictEqual(entries.map((e) => [e.kind, e.beforeStatus, e.afterStatus]), [['status_changed', 'absent', 'expected']])
    assert.deepStrictEqual(diffDay(day([], null), to([], 'absent')).map((e) => e.kind), ['status_changed'])
  })

  void it('does not add a status entry when the status only followed a visit change', () => {
    const entries = diffDay(day([v('a', '09:00', null)], 'present'), to([v('a', '09:00', '17:00')], 'checked-out'))
    assert.deepStrictEqual(entries.map((e) => e.kind), ['time_changed'])
  })

  void it('normalizes seconds', () => {
    assert.deepStrictEqual(diffDay(day([v('a', '09:00:00', '15:00:00')], 'checked-out'), to([v('a', '09:00', '15:00')], 'checked-out')), [])
  })
})

void describe('problemMessage', () => {
  void it('has a plain sentence for every problem code', () => {
    const all = ['bad-time', 'out-not-after-in', 'overlap', 'two-open', 'open-not-last', 'future-time', 'future-date', 'open-on-past-day'] as const
    for (const code of all) assert.ok(problemMessage(code).length > 10, code)
  })
})

void describe('canSaveDay', () => {
  const base = { problemCount: 0, needsChoice: false, changeCount: 0, noteChanged: false, reason: '' }
  void it('saves a time change, with or without a private note', () => {
    assert.equal(canSaveDay({ ...base, changeCount: 1 }), true)
    assert.equal(canSaveDay({ ...base, changeCount: 1, reason: 'Forgot to check out' }), true)
  })
  void it('saves a note-only edit when no private note is typed', () => {
    assert.equal(canSaveDay({ ...base, noteChanged: true }), true)
    assert.equal(canSaveDay({ ...base, noteChanged: true, reason: '   ' }), true)
  })
  void it('refuses a private note with no time change, since it would be thrown away', () => {
    assert.equal(canSaveDay({ ...base, noteChanged: true, reason: 'Mom called, ran late' }), false)
  })
  void it('refuses nothing to save, problems, or an open choice', () => {
    assert.equal(canSaveDay(base), false)
    assert.equal(canSaveDay({ ...base, changeCount: 1, problemCount: 1 }), false)
    assert.equal(canSaveDay({ ...base, changeCount: 1, needsChoice: true }), false)
  })
})
