/**
 * The sun, the sky and the light (Tykes World T1.4). The sky follows the real
 * sunrise and sunset over Camp Hill, PA on the daycare's Eastern clock, with a
 * warm glow before dawn and after dusk, stars at night, and never a black
 * scene. Colors come only from palette.ts. Pure and continuous: every value
 * changes smoothly from one minute to the next.
 *
 * Sun position: the NOAA general solar position equations (the same as the
 * NOAA Solar Calculator spreadsheet), evaluated once per date at local noon.
 */
import { easternNow } from './clock.ts'
import { OPEN_FROM, OPEN_TO } from './hours.ts'
import { mix, PALETTE } from './palette.ts'
import type { EasternNow, OpenState, Rgb, SeasonState, SkyState, Vec3 } from './types.ts'

export type { SkyState } from './types.ts'

/** Camp Hill, PA (Wikipedia, "Camp Hill, Pennsylvania"). West is negative. */
export const CAMP_HILL = { lat: 40.241089, lon: -76.926202 } as const

const RAD = Math.PI / 180
const DEG = 180 / Math.PI
/** The sun's apparent upper edge at the horizon, with refraction. */
const HORIZON_ZENITH = 90.833

interface SolarDay {
  sunrise: number
  solarNoon: number
  sunset: number
  /** Declination, radians. */
  decl: number
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
/** 0 at `from`, 1 at `to`, linear between. */
const ramp = (x: number, from: number, to: number): number => clamp01((x - from) / (to - from))

function parseDate(date: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (match === null) throw new RangeError(`Not a yyyy-MM-dd date: "${date}"`)
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

const cache = new Map<string, SolarDay>()

function solarDay(date: string): SolarDay {
  const cached = cache.get(date)
  if (cached !== undefined) return cached
  const [year, month, day] = parseDate(date)

  // Eastern offset that day, in minutes (-300 standard, -240 daylight time).
  const offset = easternNow(new Date(Date.UTC(year, month - 1, day, 12))).minutes - 720

  // Julian century at about local noon.
  const jd = Date.UTC(year, month - 1, day, 17) / 86_400_000 + 2_440_587.5
  const t = (jd - 2_451_545) / 36_525

  const l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t)
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
  const center =
    Math.sin(m * RAD) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * m * RAD) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * m * RAD) * 0.000289
  const omega = 125.04 - 1934.136 * t
  const lambda = l0 + center - 0.00569 - 0.00478 * Math.sin(omega * RAD)
  const obliquity0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60
  const obliquity = obliquity0 + 0.00256 * Math.cos(omega * RAD)
  const decl = Math.asin(Math.sin(obliquity * RAD) * Math.sin(lambda * RAD))

  const y = Math.tan((obliquity / 2) * RAD) ** 2
  const equationOfTime =
    4 *
    DEG *
    (y * Math.sin(2 * l0 * RAD) -
      2 * e * Math.sin(m * RAD) +
      4 * e * y * Math.sin(m * RAD) * Math.cos(2 * l0 * RAD) -
      0.5 * y * y * Math.sin(4 * l0 * RAD) -
      1.25 * e * e * Math.sin(2 * m * RAD))

  const lat = CAMP_HILL.lat * RAD
  const hourAngle =
    DEG *
    Math.acos(Math.cos(HORIZON_ZENITH * RAD) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl))

  const noonUtc = 720 - 4 * CAMP_HILL.lon - equationOfTime
  const result: SolarDay = {
    sunrise: noonUtc - 4 * hourAngle + offset,
    solarNoon: noonUtc + offset,
    sunset: noonUtc + 4 * hourAngle + offset,
    decl,
  }
  cache.set(date, result)
  return result
}

/** Sunrise, solar noon and sunset on `date`, as minutes on the Eastern clock. */
export function solarTimes(date: string): { sunrise: number; solarNoon: number; sunset: number } {
  const { sunrise, solarNoon, sunset } = solarDay(date)
  return { sunrise, solarNoon, sunset }
}

/**
 * Unit vector toward the sun in scene space: x east, y up, z south.
 */
function sunVector(day: SolarDay, minutes: number): Vec3 {
  const hour = ((minutes - day.solarNoon) / 4) * RAD
  const lat = CAMP_HILL.lat * RAD
  const up = Math.sin(lat) * Math.sin(day.decl) + Math.cos(lat) * Math.cos(day.decl) * Math.cos(hour)
  const east = -Math.cos(day.decl) * Math.sin(hour)
  const north = Math.cos(lat) * Math.sin(day.decl) - Math.sin(lat) * Math.cos(day.decl) * Math.cos(hour)
  return [east, up, -north]
}

/** Windows glow through the hours of care, easing over 50 minutes either side. */
function hoursGlow(minutes: number, open: OpenState): number {
  if (open === 'closed' || open === 'early_close') return 0.1
  const [fromH = 0, fromM = 0] = OPEN_FROM.split(':').map(Number)
  const [toH = 0, toM = 0] = OPEN_TO.split(':').map(Number)
  const from = fromH * 60 + fromM
  const to = toH * 60 + toM
  const lit = ramp(minutes, from - 25, from + 25) * (1 - ramp(minutes, to - 25, to + 25))
  return 0.1 + 0.9 * lit
}

const blend = (a: Rgb, b: Rgb, t: number): Rgb => mix(a, b, clamp01(t))

/** The sky and light at `now`. */
export function skyAt(now: EasternNow, season: SeasonState, open: OpenState): SkyState {
  const day = solarDay(now.date)
  const sunDir = sunVector(day, now.minutes)
  const elevation = Math.asin(Math.max(-1, Math.min(1, sunDir[1]))) * DEG

  // Every ramp spans at least 12 degrees of sun height, so no value moves
  // more than about 0.02 per minute even at the fastest sunrise.
  const daylight = ramp(elevation, -4, 12)
  const glow = clamp01(1 - Math.abs(elevation + 1) / 13)
  const stars = 1 - ramp(elevation, -16, -3)

  const top = blend(blend(PALETTE.skyNightTop, PALETTE.skyDayTop, daylight), PALETTE.skyDuskTop, glow * 0.45)
  const horizon = blend(
    blend(PALETTE.skyNightHorizon, PALETTE.skyDayHorizon, daylight),
    PALETTE.skyDuskHorizon,
    glow * 0.8,
  )
  // Snow on the ground lifts the haze a little.
  const fog = blend(blend(horizon, top, 0.25), PALETTE.snow, season.snow * 0.12)

  const sunIntensity = ramp(elevation, -2, 14) * (0.5 + 0.35 * clamp01(Math.sin(elevation * RAD)))
  const sunColor = blend(PALETTE.sunLow, PALETTE.sunDay, ramp(elevation, 0, 25))
  const ambient = blend(PALETTE.ambientNight, PALETTE.ambientDay, daylight)
  // Never below 0.38: a moonlit night, never a black one.
  const ambientIntensity = 0.38 + 0.42 * daylight + 0.05 * season.snow

  return {
    top,
    horizon,
    fog,
    sunDir,
    sunColor,
    sunIntensity,
    ambient,
    ambientIntensity,
    stars,
    windowGlow: hoursGlow(now.minutes, open),
  }
}
