import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  correctionsFor,
  describeCorrectionEnglish,
  newAttendanceCorrections,
  visitRangeText,
} from '../src/lib/correctionNotices.ts'
import type { AttendanceCorrection } from '../src/types.ts'

function c(id: string, childId: string, date: string, correctedAt: string): AttendanceCorrection {
  return {
    id,
    childId,
    date,
    kind: 'time_changed',
    visitId: 'v1',
    beforeIn: '08:00',
    beforeOut: null,
    afterIn: '08:00',
    afterOut: '15:00',
    beforeStatus: null,
    afterStatus: null,
    reason: '',
    correctedAt,
  }
}

const fmt = (t: string): string => `@${t}`

void describe('correctionsFor', () => {
  const all = [
    c('a', 'kid1', '2026-11-10', '2026-11-11T10:00:00Z'),
    c('b', 'kid2', '2026-11-10', '2026-11-11T11:00:00Z'),
    c('c', 'kid1', '2026-11-12', '2026-11-13T09:00:00Z'),
  ]
  void it('keeps only the given children, newest first', () => {
    assert.deepEqual(correctionsFor(all, new Set(['kid1'])).map((x) => x.id), ['c', 'a'])
  })
  void it('can narrow to one day', () => {
    assert.deepEqual(correctionsFor(all, new Set(['kid1']), '2026-11-10').map((x) => x.id), ['a'])
  })
  void it('returns nothing for a family with no children in the list', () => {
    assert.deepEqual(correctionsFor(all, new Set<string>()), [])
  })
})

void describe('newAttendanceCorrections', () => {
  const all = [c('a', 'k', 'd', '2026-11-11T10:00:00Z'), c('b', 'k', 'd', '2026-11-13T10:00:00Z')]
  void it('is everything when the section was never opened', () => {
    assert.equal(newAttendanceCorrections(all, undefined).length, 2)
  })
  void it('is only what came after the last look', () => {
    assert.deepEqual(newAttendanceCorrections(all, '2026-11-12T00:00:00Z').map((x) => x.id), ['b'])
  })
  void it('is nothing once everything has been seen', () => {
    assert.equal(newAttendanceCorrections(all, '2026-11-14T00:00:00Z').length, 0)
  })
})

void describe('visitRangeText', () => {
  void it('shows both ends', () => assert.equal(visitRangeText('08:00', '15:00', fmt, 'none'), '@08:00 – @15:00'))
  void it('names the missing check-out', () => assert.equal(visitRangeText('08:00', null, fmt, 'none'), '@08:00 – none'))
})

void describe('describeCorrectionEnglish', () => {
  const base = { beforeIn: null, beforeOut: null, afterIn: null, afterOut: null, beforeStatus: null, afterStatus: null }
  void it('describes a changed visit before → after', () => {
    assert.equal(
      describeCorrectionEnglish({ ...base, kind: 'time_changed', beforeIn: '08:00', beforeOut: null, afterIn: '08:00', afterOut: '15:00' }, fmt),
      'Visit changed: @08:00 – no check-out → @08:00 – @15:00',
    )
  })
  void it('describes an added visit', () => {
    assert.equal(describeCorrectionEnglish({ ...base, kind: 'visit_added', afterIn: '16:00', afterOut: '17:00' }, fmt), 'Visit added: @16:00 – @17:00')
  })
  void it('describes a removed visit', () => {
    assert.equal(describeCorrectionEnglish({ ...base, kind: 'visit_removed', beforeIn: '08:00', beforeOut: '09:00' }, fmt), 'Visit removed: @08:00 – @09:00')
  })
  void it('describes absent and no-record day changes in plain words', () => {
    assert.equal(describeCorrectionEnglish({ ...base, kind: 'status_changed', beforeStatus: null, afterStatus: 'absent' }, fmt), 'Day changed from no record to absent')
    assert.equal(describeCorrectionEnglish({ ...base, kind: 'status_changed', beforeStatus: 'absent', afterStatus: 'expected' }, fmt), 'Day changed from absent to no record')
  })
})
