/**
 * The month grid on the owner's Family Calendar. Pure and import-free, like
 * src/lib/visits.ts, so Node's test runner can load it. Dates are plain
 * `yyyy-MM-dd` / `yyyy-MM` strings; day-of-week math runs in UTC so the
 * device's own time zone can never shift a day.
 */

const pad = (n: number): string => String(n).padStart(2, '0')

function parseMonth(month: string): { year: number; monthIndex: number } {
  const [y, m] = month.split('-')
  return { year: Number(y), monthIndex: Number(m) - 1 }
}

/** Sunday-first weeks of the month; `null` marks a day outside it. */
export function monthWeeks(month: string): (string | null)[][] {
  const { year, monthIndex } = parseMonth(month)
  const leading = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()

  const cells: (string | null)[] = Array.from({ length: leading }, () => null)
  for (let day = 1; day <= daysInMonth; day++) cells.push(`${month}-${pad(day)}`)
  while (cells.length % 7 !== 0) cells.push(null)

  const weeks: (string | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** The month `delta` months away, as `yyyy-MM`. */
export function shiftMonth(month: string, delta: number): string {
  const { year, monthIndex } = parseMonth(month)
  const shifted = new Date(Date.UTC(year, monthIndex + delta, 1))
  return `${String(shifted.getUTCFullYear())}-${pad(shifted.getUTCMonth() + 1)}`
}

/** The entries that fall on `day`, counting every day a multi-day entry covers. Order is kept. An empty end date means a single day. */
export function entriesOnDay<T extends { date: string; endsOn?: string }>(entries: readonly T[], day: string): T[] {
  return entries.filter((entry) => entry.date <= day && day <= (entry.endsOn || entry.date))
}
