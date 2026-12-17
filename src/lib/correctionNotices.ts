/**
 * Attendance corrections as the owner reads them. Pure and import-free (type
 * imports are erased), like src/lib/visits.ts, so Node's test runner can load it.
 *
 * A correction is one change the owner made to a day's times. Corrections are
 * her private record (owner request, 2026-12-17): families only ever see the
 * corrected times, never that they were changed. She sees these sentences while
 * she edits, in the day's history, and on Ro's confirm card.
 */
import type { AttendanceStatus, AttendanceCorrection } from '../types'
import type { CorrectionDraft } from './attendanceEdit'

/** The corrections for the given children (and day, if given), newest first. */
export function correctionsFor(
  corrections: readonly AttendanceCorrection[],
  childIds: ReadonlySet<string>,
  date?: string,
): AttendanceCorrection[] {
  return corrections
    .filter((c) => childIds.has(c.childId) && (date === undefined || c.date === date))
    .sort((a, b) => (a.correctedAt < b.correctedAt ? 1 : a.correctedAt > b.correctedAt ? -1 : 0))
}

/** "8:00 AM – 3:00 PM", or "8:00 AM – no check-out" while the visit has no end. */
export function visitRangeText(
  checkIn: string | null,
  checkOut: string | null,
  format: (time: string) => string,
  noCheckOut: string,
): string {
  const start = checkIn === null ? '?' : format(checkIn)
  return `${start} – ${checkOut === null ? noCheckOut : format(checkOut)}`
}

function statusWord(status: AttendanceStatus | null): string {
  if (status === null || status === 'expected') return 'no record'
  if (status === 'absent') return 'absent'
  return status
}

type Described = Pick<
  CorrectionDraft,
  'kind' | 'beforeIn' | 'beforeOut' | 'afterIn' | 'afterOut' | 'beforeStatus' | 'afterStatus'
>

/** One plain English line for the owner: what changed, before → after. */
export function describeCorrectionEnglish(c: Described, format: (time: string) => string): string {
  const before = visitRangeText(c.beforeIn, c.beforeOut, format, 'no check-out')
  const after = visitRangeText(c.afterIn, c.afterOut, format, 'no check-out')
  switch (c.kind) {
    case 'time_changed':
      return `Visit changed: ${before} → ${after}`
    case 'visit_added':
      return `Visit added: ${after}`
    case 'visit_removed':
      return `Visit removed: ${before}`
    case 'status_changed':
      return `Day changed from ${statusWord(c.beforeStatus)} to ${statusWord(c.afterStatus)}`
  }
}
