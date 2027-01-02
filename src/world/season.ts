/**
 * The season engine (Tykes World T1.2). Maps an Eastern date to how the tree,
 * the roof and the ground look, Northern hemisphere, with smooth ramps so the
 * scene never jumps from one day to the next. No holidays in any of it. Pure.
 *
 * Every ramp is linear between two month-day dates of the same year. Days are
 * counted with UTC date arithmetic, so leap years come out right whatever
 * zone the machine is in.
 */
import type { SeasonName, SeasonState } from './types.ts'

const DAY_MS = 86_400_000
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Day of the year (0 = Jan 1) for a real yyyy-MM-dd, or RangeError. */
function parse(date: string): { year: number; day: number } {
  const match = ISO_DATE.exec(date)
  if (match === null) throw new RangeError(`Not a yyyy-MM-dd date: "${date}"`)
  const year = Number(match[1])
  const month = Number(match[2])
  const dayOfMonth = Number(match[3])
  const at = Date.UTC(year, month - 1, dayOfMonth)
  const check = new Date(at)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== dayOfMonth) {
    throw new RangeError(`Not a real date: "${date}"`)
  }
  return { year, day: Math.round((at - Date.UTC(year, 0, 1)) / DAY_MS) }
}

/** Day of the year of a month-day in `year`. */
function md(year: number, month: number, day: number): number {
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / DAY_MS)
}

/** 0 before `from`, 1 after `to`, linear between. */
function ramp(day: number, from: number, to: number): number {
  if (day <= from) return 0
  if (day >= to) return 1
  return (day - from) / (to - from)
}

/** How the tree, roof and ground look on `date` (yyyy-MM-dd). */
export function seasonOn(date: string): SeasonState {
  const { year, day } = parse(date)
  const at = (month: number, dayOfMonth: number) => md(year, month, dayOfMonth)

  // Green to autumn colors from 09-22 to 10-15; held through winter; eased
  // back to green over the fortnight before spring, while the tree is bare.
  const turn = day < at(6, 1) ? 1 - ramp(day, at(3, 6), at(3, 20)) : ramp(day, at(9, 22), at(10, 15))

  // Full canopy until 10-25, bare by 12-01; bare until 04-10, full by 05-10.
  const leaf = day < at(7, 1) ? ramp(day, at(4, 10), at(5, 10)) : 1 - ramp(day, at(10, 25), at(12, 1))

  // Only live weather can add snow; a calendar date never establishes snow cover.
  const snow = 0

  // A triangle peaking on 04-25.
  const blossom = day <= at(4, 25) ? ramp(day, at(4, 10), at(4, 25)) : 1 - ramp(day, at(4, 25), at(5, 10))

  // The string lights: up 12-01, down after 01-06 (the owner's call, 2026-12-09).
  // Owner requested an early takedown for the 2026–27 season on Jan 2.
  const earlyTakedown = year === 2027 && day >= at(1, 2) && day <= at(1, 6)
  const lights = !earlyTakedown && (day >= at(12, 1) || day <= at(1, 6)) ? 1 : 0

  let name: SeasonName = 'winter'
  if (day >= at(12, 21)) name = 'winter'
  else if (day >= at(9, 22)) name = 'autumn'
  else if (day >= at(6, 21)) name = 'summer'
  else if (day >= at(3, 20)) name = 'spring'

  return { name, leaf, turn, snow, blossom, lights }
}
