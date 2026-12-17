/**
 * Correcting attendance times (the editor on the admin Attendance page, and
 * Ro's `attendance_correct`). Pure and import-free (type imports are erased),
 * like src/lib/visits.ts, so Node's test runner can load it and the api/
 * functions can share it.
 *
 * `attendance_visits` holds every arrival and departure; the day's
 * AttendanceRecord is the summary. These functions keep the two agreeing:
 * `validateVisits` says whether an edited set of visits is allowed,
 * `summarizeDay` works out the day record from them, and `diffDay` works out
 * what changed, which is kept as the owner's private correction record. The database
 * function `correct_attendance_day` (migration 0028) enforces the shape rules
 * again; the "touched", "future time" and "open on a past day" rules live only
 * here.
 */
import type { AttendanceStatus } from '../types'

/** One visit being edited. Times are 24h `HH:mm`; null checkOut = still here. */
export interface VisitDraft {
  id: string
  checkIn: string
  checkOut: string | null
}

export interface EditContext {
  /** The day being corrected, yyyy-MM-dd. */
  date: string
  /** Today at the daycare, yyyy-MM-dd. */
  today: string
  /** The time now at the daycare, HH:mm. */
  nowHHmm: string
}

export type ProblemCode =
  | 'bad-time'
  | 'out-not-after-in'
  | 'overlap'
  | 'two-open'
  | 'open-not-last'
  | 'future-time'
  | 'future-date'
  | 'open-on-past-day'

export interface Problem {
  code: ProblemCode
  visitId: string | null
}

/** Postgres `time` reads back as HH:mm:ss; compare and show as HH:mm. */
function hhmm(value: string): string {
  return value.slice(0, 5)
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

function sameOut(a: string | null, b: string | null): boolean {
  return a === null || b === null ? a === b : hhmm(a) === hhmm(b)
}

/**
 * Everything wrong with `after`, or `[]` when it can be saved. `before` is what
 * is on file: a visit that is unchanged from it is exempt from the rules about
 * its own times, so an old visit that was checked in and out in the same minute
 * never blocks fixing a different one.
 */
export function validateVisits(after: readonly VisitDraft[], before: readonly VisitDraft[], ctx: EditContext): Problem[] {
  if (ctx.date > ctx.today) return [{ code: 'future-date', visitId: null }]

  const onFile = new Map(before.map((visit) => [visit.id, visit]))
  const problems: Problem[] = []
  const usable: VisitDraft[] = []

  for (const visit of after) {
    const checkIn = hhmm(visit.checkIn)
    const checkOut = visit.checkOut === null ? null : hhmm(visit.checkOut)
    if (!TIME_PATTERN.test(checkIn) || (checkOut !== null && !TIME_PATTERN.test(checkOut))) {
      problems.push({ code: 'bad-time', visitId: visit.id })
      continue
    }
    usable.push({ id: visit.id, checkIn, checkOut })

    const old = onFile.get(visit.id)
    const touched = old === undefined || hhmm(old.checkIn) !== checkIn || !sameOut(old.checkOut, checkOut)
    if (!touched) continue
    if (checkOut !== null && checkOut <= checkIn) problems.push({ code: 'out-not-after-in', visitId: visit.id })
    if (checkOut === null && ctx.date < ctx.today) problems.push({ code: 'open-on-past-day', visitId: visit.id })
    if (ctx.date === ctx.today && (checkIn > ctx.nowHHmm || (checkOut !== null && checkOut > ctx.nowHHmm))) {
      problems.push({ code: 'future-time', visitId: visit.id })
    }
  }

  const ordered = [...usable].sort((a, b) => (a.checkIn < b.checkIn ? -1 : a.checkIn > b.checkIn ? 1 : 0))
  const open = ordered.filter((visit) => visit.checkOut === null)
  if (open.length > 1) problems.push({ code: 'two-open', visitId: open[1]?.id ?? null })
  ordered.forEach((visit, index) => {
    const next = ordered[index + 1]
    if (next === undefined) return
    if (visit.checkOut === null) problems.push({ code: 'open-not-last', visitId: visit.id })
    else if (visit.checkOut > next.checkIn) problems.push({ code: 'overlap', visitId: next.id })
  })
  return problems
}

/** A plain sentence for the owner for each thing `validateVisits` can refuse. */
export function problemMessage(code: ProblemCode): string {
  switch (code) {
    case 'bad-time':
      return 'Enter each time as hours and minutes.'
    case 'out-not-after-in':
      return 'The check-out has to be later than the check-in.'
    case 'overlap':
      return 'Two visits overlap. A child cannot be in twice at the same time.'
    case 'two-open':
      return 'Only one visit can still be open. Give the earlier one a check-out time.'
    case 'open-not-last':
      return 'A visit with no check-out has to be the last one of the day.'
    case 'future-time':
      return 'That time has not happened yet today.'
    case 'future-date':
      return 'Times can only be corrected for today or earlier days.'
    case 'open-on-past-day':
      return 'A past day cannot have a child still here. Add a check-out time.'
  }
}

export interface DaySummary {
  checkIn: string | null
  checkOut: string | null
  status: AttendanceStatus
}

/**
 * The day record that follows from its visits: first arrival, latest
 * departure (none while a visit is open), `present` while someone is here and
 * `checked-out` once everyone has left. With no visits the day is whatever
 * `whenNone` says.
 */
export function summarizeDay(visits: readonly VisitDraft[], whenNone: 'absent' | 'expected'): DaySummary {
  if (visits.length === 0) return { checkIn: null, checkOut: null, status: whenNone }
  const ins = visits.map((visit) => hhmm(visit.checkIn)).sort()
  const stillHere = visits.some((visit) => visit.checkOut === null)
  const outs = visits.flatMap((visit) => (visit.checkOut === null ? [] : [hhmm(visit.checkOut)])).sort()
  return {
    checkIn: ins[0] ?? null,
    checkOut: stillHere ? null : (outs[outs.length - 1] ?? null),
    status: stillHere ? 'present' : 'checked-out',
  }
}

export interface SaveCheck {
  problemCount: number
  needsChoice: boolean
  changeCount: number
  noteChanged: boolean
  /** The owner's private note. It is stored only on correction rows, so it needs a time change to keep it. */
  reason: string
}

/**
 * Whether the day editor may save. A private note with no time change is
 * refused: nothing would carry it, so it would be silently thrown away.
 */
export function canSaveDay(check: SaveCheck): boolean {
  if (check.problemCount > 0 || check.needsChoice) return false
  if (check.changeCount === 0 && check.reason.trim().length > 0) return false
  return check.changeCount > 0 || check.noteChanged
}

export type CorrectionKind = 'time_changed' | 'visit_added' | 'visit_removed' | 'status_changed'

/** One change to a day, kept as the owner's private correction record. */
export interface CorrectionDraft {
  kind: CorrectionKind
  visitId: string | null
  beforeIn: string | null
  beforeOut: string | null
  afterIn: string | null
  afterOut: string | null
  beforeStatus: AttendanceStatus | null
  afterStatus: AttendanceStatus | null
}

interface DayState {
  visits: readonly VisitDraft[]
  /** The day's status, or null when it has no attendance record at all. */
  status: AttendanceStatus | null
}

function entry(kind: CorrectionKind, visitId: string | null, before: VisitDraft | undefined, after: VisitDraft | undefined): CorrectionDraft {
  return {
    kind,
    visitId,
    beforeIn: before === undefined ? null : hhmm(before.checkIn),
    beforeOut: before?.checkOut == null ? null : hhmm(before.checkOut),
    afterIn: after === undefined ? null : hhmm(after.checkIn),
    afterOut: after?.checkOut == null ? null : hhmm(after.checkOut),
    beforeStatus: null,
    afterStatus: null,
  }
}

/**
 * What changed between two versions of a day, matched by visit id. A status
 * change is reported only when no visit changed: present → checked-out that
 * merely follows a visit being closed is not news of its own, and "no record"
 * and "expected" are the same thing.
 */
export function diffDay(before: DayState, after: DayState & { status: AttendanceStatus }): CorrectionDraft[] {
  const was = new Map(before.visits.map((visit) => [visit.id, visit]))
  const now = new Map(after.visits.map((visit) => [visit.id, visit]))
  const entries: CorrectionDraft[] = []

  for (const visit of after.visits) {
    const old = was.get(visit.id)
    if (old === undefined) entries.push(entry('visit_added', visit.id, undefined, visit))
    else if (hhmm(old.checkIn) !== hhmm(visit.checkIn) || !sameOut(old.checkOut, visit.checkOut)) {
      entries.push(entry('time_changed', visit.id, old, visit))
    }
  }
  for (const visit of before.visits) {
    if (!now.has(visit.id)) entries.push(entry('visit_removed', visit.id, visit, undefined))
  }

  const beforeStatus = before.status ?? 'expected'
  if (entries.length === 0 && beforeStatus !== after.status) {
    entries.push({
      kind: 'status_changed',
      visitId: null,
      beforeIn: null,
      beforeOut: null,
      afterIn: null,
      afterOut: null,
      beforeStatus: before.status,
      afterStatus: after.status,
    })
  }
  return entries
}
