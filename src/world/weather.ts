/**
 * Live weather over the Yard (blueprint §06A). Pure: which readings count, how
 * long they last, and how the yard eases from one to the next. What each
 * amount looks like is candidate/weatherLook.ts and the candidate shaders.
 *
 * It is scenery only. With no reading, or an old one, every amount is 0 and
 * the yard is exactly the calendar's. Imports nothing, so the server module
 * (api/_lib/weather.ts) can share the types.
 */

/** Every amount runs 0 to 1. */
export interface Weather {
  cloud: number
  rain: number
  /** Snow falling now. What lies on the ground is the calendar's (season.ts). */
  snow: number
  fog: number
  wind: number
}

/** What GET /api/weather answers with. */
export interface Reading extends Weather {
  /** ISO time the station observed it. */
  observedAt: string
}

/** What the yard shows at this instant. */
export interface Shown extends Weather {
  /** How wet the ground is. */
  wet: number
  /** 1 while a reading is showing, 0 when the calendar decides alone. */
  known: number
}

/** A reading older than this is no reading. */
export const STALE_MS = 90 * 60_000
/** How far ahead of the visitor's own clock a reading may be. */
const CLOCK_SLACK_MS = 10 * 60_000
const FIRST_EASE_MS = 8_000
const LATER_EASE_MS = 60_000

const AMOUNTS = ['cloud', 'rain', 'snow', 'fog', 'wind'] as const
const SHOWN = [...AMOUNTS, 'wet', 'known'] as const

export const NO_WEATHER: Shown = Object.freeze({ cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0, wet: 0, known: 0 })

/** A reading out of an untrusted answer, or null. */
export function readingFrom(value: unknown): Reading | null {
  if (typeof value !== 'object' || value === null) return null
  const fields = new Map<string, unknown>(Object.entries(value))
  const observedAt = fields.get('observedAt')
  if (typeof observedAt !== 'string' || !Number.isFinite(Date.parse(observedAt))) return null
  const amounts = { cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0 }
  for (const name of AMOUNTS) {
    const amount = fields.get(name)
    if (typeof amount !== 'number' || !(amount >= 0 && amount <= 1)) return null
    amounts[name] = amount
  }
  return { ...amounts, observedAt }
}

export function isFresh(reading: Reading, wallMs: number): boolean {
  const age = wallMs - Date.parse(reading.observedAt)
  return age <= STALE_MS && age >= -CLOCK_SLACK_MS
}

const shownFor = ({ cloud, rain, snow, fog, wind }: Weather): Shown => ({
  cloud, rain, snow, fog, wind,
  // Even a drizzle darkens the paving; steady rain soaks it.
  wet: rain > 0 ? Math.min(1, 0.45 + 0.7 * rain) : 0,
  known: 1,
})

const same = (a: Shown, b: Shown): boolean => SHOWN.every((name) => a[name] === b[name])

export interface WeatherModel {
  /** A new answer from the feed: a reading, or null when there is none. */
  report(reading: Reading | null, wallMs: number): void
  /** What to show now. The same object comes back while nothing changes. */
  at(wallMs: number): Shown
  /** Lab only: a fixed state, or null to go back to none. */
  hold(weather: Weather | null): void
}

export function createWeather(): WeatherModel {
  let from = NO_WEATHER
  let to = NO_WEATHER
  let start = 0
  let ms = 1
  let expires = Infinity

  const show = (wallMs: number): Shown => {
    const t = Math.max(0, Math.min(1, (wallMs - start) / ms))
    if (t >= 1 || from === to) return to
    const eased = t * t * (3 - 2 * t)
    const out = { ...NO_WEATHER }
    for (const name of SHOWN) out[name] = from[name] + (to[name] - from[name]) * eased
    return out
  }
  const turn = (next: Shown, wallMs: number): void => {
    if (same(next, to)) return
    const first = same(to, NO_WEATHER) && show(wallMs) === to
    from = show(wallMs)
    to = next
    start = wallMs
    ms = first ? FIRST_EASE_MS : LATER_EASE_MS
  }
  /** Runs a reading out from the moment it went stale, not from when someone next looks. */
  const expire = (wallMs: number): void => {
    if (wallMs <= expires) return
    const at = expires
    expires = Infinity
    turn(NO_WEATHER, at)
  }

  return {
    report(reading, wallMs) {
      expire(wallMs)
      if (reading === null || !isFresh(reading, wallMs)) {
        expires = Infinity
        turn(NO_WEATHER, wallMs)
        return
      }
      expires = Date.parse(reading.observedAt) + STALE_MS
      turn(shownFor(reading), wallMs)
    },
    at(wallMs) {
      expire(wallMs)
      return show(wallMs)
    },
    hold(weather) {
      to = weather === null ? NO_WEATHER : shownFor(weather)
      from = to
      expires = Infinity
    },
  }
}
