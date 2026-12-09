/**
 * The daycare's clock (Tykes World T1.1). The sky, the windows and the Open
 * sign follow Eastern time, never the visitor's device: families live in many
 * countries. Pure: no runtime imports, so Node's test runner loads it.
 */
import type { EasternNow } from './types.ts'

/**
 * Camp Hill, PA. The same value as `DAYCARE_TIME_ZONE` in src/lib/helpers.ts
 * and api/_lib/ai/clock.ts; tests/worldClock.test.ts keeps the three equal.
 * It is repeated rather than imported because helpers.ts pulls in date-fns.
 */
export const DAYCARE_TIME_ZONE = 'America/New_York'

const PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: DAYCARE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
})

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((entry) => entry.type === type)?.value ?? ''
}

/** The given instant as the daycare sees it. */
export function easternNow(at: Date): EasternNow {
  const parts = PARTS.formatToParts(at)
  const day = WEEKDAYS.indexOf(part(parts, 'weekday') as (typeof WEEKDAYS)[number])
  if (day < 0) throw new RangeError(`Could not read the weekday for ${at.toISOString()}`)
  return {
    date: `${part(parts, 'year')}-${part(parts, 'month')}-${part(parts, 'day')}`,
    minutes: Number(part(parts, 'hour')) * 60 + Number(part(parts, 'minute')),
    weekday: day as EasternNow['weekday'],
  }
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

/** "17:30" → 1050. Throws RangeError on anything that is not a 24-hour HH:mm. */
export function hhmmToMinutes(hhmm: string): number {
  const match = HHMM.exec(hhmm)
  if (match === null) throw new RangeError(`Not a 24-hour HH:mm time: "${hhmm}"`)
  return Number(match[1]) * 60 + Number(match[2])
}
