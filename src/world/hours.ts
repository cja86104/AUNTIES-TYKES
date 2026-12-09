/**
 * Hours of care and the Open sign (Tykes World T1.3). Decides whether the
 * windows glow and what the sign says. Pure.
 *
 * Closures and early closes are read the same way as the attendance resolver
 * (src/lib/schedule.ts): a closure covers startsOn through endsOn inclusive,
 * an early close with no time is ignored, a database time with seconds is cut
 * to HH:mm, and the earliest early close of the day wins. Weekends are
 * ordinary days (the owner also runs a camp).
 */
import type { CalendarEvent } from '../types.ts'
import { hhmmToMinutes } from './clock.ts'
import type { EasternNow, OpenState } from './types.ts'

/**
 * Decision D3 (spec): the hours of care, until the owner's real hours are
 * confirmed. Settings hours are free text ("TBD — add before launch"), so they
 * cannot drive this yet.
 */
export const OPEN_FROM = '08:00'
export const OPEN_TO = '17:30'

export type HoursEvent = Pick<CalendarEvent, 'kind' | 'startsOn' | 'endsOn' | 'closesAt'>

function covers(event: HoursEvent, date: string): boolean {
  return event.startsOn <= date && date <= (event.endsOn ?? event.startsOn)
}

/** Whether the daycare is open at `now`, given the calendar's events. */
export function openStateAt(now: EasternNow, events: readonly HoursEvent[]): OpenState {
  const todays = events.filter((event) => covers(event, now.date))
  if (todays.some((event) => event.kind === 'closure')) return 'closed'

  const from = hhmmToMinutes(OPEN_FROM)
  const to = hhmmToMinutes(OPEN_TO)
  if (now.minutes < from) return 'before_hours'
  if (now.minutes >= to) return 'after_hours'

  const earlyClose = todays
    .filter((event) => event.kind === 'early_close' && typeof event.closesAt === 'string' && event.closesAt !== '')
    .map((event) => hhmmToMinutes((event.closesAt ?? '').slice(0, 5)))
    .sort((a, b) => a - b)[0]
  if (earlyClose !== undefined && now.minutes >= earlyClose) return 'early_close'
  return 'open'
}
