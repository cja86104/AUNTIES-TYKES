/**
 * Attendance corrections as the people reading them see them. Pure and
 * import-free (type imports are erased), like src/lib/visits.ts, so Node's
 * test runner can load it.
 *
 * A correction is one change the owner made to a day's times. Parents are told
 * about every one that concerns their own child; the owner sees the same
 * sentences while she edits and in the day's history.
 */
import type { AttendanceStatus, AttendanceCorrection } from '../types'
import type { CorrectionDraft } from './attendanceEdit'

/** A person only ever sees their own children's corrections, newest first. */
export function correctionsFor(
  corrections: readonly AttendanceCorrection[],
  childIds: ReadonlySet<string>,
  date?: string,
): AttendanceCorrection[] {
  return corrections
    .filter((c) => childIds.has(c.childId) && (date === undefined || c.date === date))
    .sort((a, b) => (a.correctedAt < b.correctedAt ? 1 : a.correctedAt > b.correctedAt ? -1 : 0))
}

/** Corrected since the section was last opened. Never opened means all of them. */
export function newAttendanceCorrections(
  corrections: readonly AttendanceCorrection[],
  seenAt: string | undefined,
): AttendanceCorrection[] {
  return corrections.filter((c) => seenAt === undefined || c.correctedAt > seenAt)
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
