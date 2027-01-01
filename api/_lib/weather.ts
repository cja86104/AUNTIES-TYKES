import { z } from 'zod'
import type { Reading, Weather } from '../../src/world/weather.js'

/**
 * The Yard's live weather, server side (blueprint §06A). NOT PUBLIC YET: there
 * is no api/weather.ts until the owner releases the upgrade, so nothing calls
 * this in production.
 *
 * It asks the National Weather Service about one fixed public station and
 * answers with five amounts and a time. It takes nothing from the visitor and
 * passes nothing on. Scenery only: no temperature, no warning, no forecast,
 * and "no reading" for anything it does not recognize.
 *
 * The service needs a contact in the User-Agent. It comes from the server-only
 * WEATHER_CONTACT variable, never from the code: this repository is public.
 */

/** Capital City Airport, New Cumberland: the nearest official station to Camp Hill. Never the daycare's address. */
export const STATION = 'KCXY'
export const UPSTREAM_TIMEOUT_MS = 4000

const KEEP = 'public, max-age=0, s-maxage=600, stale-while-revalidate=1200'
const KEEP_BRIEFLY = 'public, max-age=0, s-maxage=60'

const COVER = { SKC: 0, CLR: 0, FEW: 0.15, SCT: 0.4, BKN: 0.75, OVC: 1, VV: 1 } as const

/** The service's own list, less `unknown`: an unrecognized condition is no reading. */
const CONDITIONS = [
  'fog_mist', 'dust_storm', 'dust', 'drizzle', 'funnel_cloud', 'fog', 'smoke', 'hail', 'snow_pellets', 'haze', 'ice_crystals',
  'ice_pellets', 'dust_whirls', 'spray', 'rain', 'sand', 'snow_grains', 'snow', 'squalls', 'sand_storm', 'thunderstorms', 'volcanic_ash',
] as const

const Quantity = z.object({ value: z.number().nullish(), unitCode: z.string().optional(), qualityControl: z.string().optional() }).nullish()

const Observation = z.object({
  properties: z.object({
    timestamp: z.string().refine((at) => Number.isFinite(Date.parse(at))),
    presentWeather: z.array(z.object({
      intensity: z.enum(['light', 'heavy']).nullish(),
      modifier: z.enum(['patches', 'blowing', 'low_drifting', 'freezing', 'shallow', 'partial', 'showers']).nullish(),
      weather: z.enum(CONDITIONS),
      inVicinity: z.boolean().optional(),
    })),
    cloudLayers: z.array(z.object({ amount: z.enum(['OVC', 'BKN', 'SCT', 'FEW', 'SKC', 'CLR', 'VV']) })).nullish(),
    windSpeed: Quantity,
    windGust: Quantity,
  }),
})

/** Kilometres an hour; 0 when missing, rejected by the service's own checks, or in a unit we do not know. */
function speed(quantity: z.infer<typeof Quantity>): number {
  if (quantity?.value == null || quantity.qualityControl === 'X') return 0
  if (quantity.unitCode === 'wmoUnit:km_h-1') return quantity.value
  if (quantity.unitCode === 'wmoUnit:m_s-1') return quantity.value * 3.6
  return 0
}

/** What a station's observation means for the yard, or null when it cannot be read with confidence. */
export function toReading(json: unknown): Reading | null {
  const parsed = Observation.safeParse(json)
  if (!parsed.success) return null
  const { timestamp, presentWeather, cloudLayers, windSpeed, windGust } = parsed.data.properties

  const now: Weather = { cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0 }
  const atLeast = (name: keyof Weather, amount: number): void => {
    now[name] = Math.max(now[name], amount)
  }
  for (const layer of cloudLayers ?? []) atLeast('cloud', COVER[layer.amount])

  let thunder = false
  for (const { weather, intensity, modifier, inVicinity } of presentWeather) {
    if (inVicinity === true) continue
    const pick = (light: number, plain: number, heavy: number): number => (intensity === 'light' ? light : intensity === 'heavy' ? heavy : plain)
    const thin = modifier === 'patches' || modifier === 'shallow' || modifier === 'partial'
    if (weather === 'thunderstorms') thunder = true
    else if (weather === 'hail' || weather === 'ice_pellets' || weather === 'snow_pellets' || modifier === 'freezing' && (weather === 'rain' || weather === 'drizzle')) {
      const amount = pick(0.2, 0.28, 0.35)
      atLeast('rain', amount)
      atLeast('snow', amount)
    } else if (weather === 'rain') atLeast('rain', pick(0.35, 0.65, 1))
    else if (weather === 'drizzle') atLeast('rain', pick(0.12, 0.18, 0.28))
    else if (weather === 'snow' && modifier !== 'blowing' && modifier !== 'low_drifting') atLeast('snow', pick(0.3, 0.65, 1))
    else if (weather === 'snow_grains') atLeast('snow', 0.2)
    else if (weather === 'ice_crystals') atLeast('snow', 0.1)
    else if (weather === 'fog') atLeast('fog', thin ? 0.45 : 0.9)
    else if (weather === 'fog_mist') atLeast('fog', 0.35)
    else if (weather === 'haze' || weather === 'smoke') atLeast('fog', 0.2)
    else if (weather === 'squalls') atLeast('wind', 0.8)
  }
  const falling = Math.max(now.rain, now.snow)
  // No sky report: only something overhead tells us it is cloudy. Otherwise do not guess.
  if ((cloudLayers ?? []).length === 0 && falling === 0 && now.fog < 0.35) return null
  if (falling > 0) atLeast('cloud', falling < 0.3 ? 0.8 : 0.9)
  if (thunder) {
    atLeast('cloud', 1)
    atLeast('wind', 0.7)
    if (now.rain > 0) now.rain = 1
  }
  // 55 km/h, a strong breeze with whole trees moving, is as far as the yard goes.
  atLeast('wind', Math.min(1, Math.max(speed(windSpeed), speed(windGust) * 0.8) / 55))
  return { ...now, observedAt: new Date(timestamp).toISOString() }
}

export interface WeatherAnswer {
  status: 200 | 405
  cacheControl: string
  body: { reading: Reading | null }
}

/** The whole answer to one request. Never throws, and never says why there is no reading. */
export async function answerWeather(
  method: string | undefined,
  contact: string | undefined,
  ask: typeof fetch = fetch,
  timeoutMs: number = UPSTREAM_TIMEOUT_MS,
): Promise<WeatherAnswer> {
  if (method !== 'GET') return { status: 405, cacheControl: 'no-store', body: { reading: null } }
  const none: WeatherAnswer = { status: 200, cacheControl: KEEP_BRIEFLY, body: { reading: null } }
  if (contact === undefined || !/^[^\s()@]+@[^\s()@]+$/.test(contact)) return none
  try {
    const response = await ask(`https://api.weather.gov/stations/${STATION}/observations/latest`, {
      headers: { Accept: 'application/geo+json', 'User-Agent': `(auntiestykes.com, ${contact})` },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return none
    const reading = toReading(await response.json())
    return reading === null ? none : { status: 200, cacheControl: KEEP, body: { reading } }
  } catch {
    // Slow, unreachable or unreadable: the yard simply follows its calendar.
    return none
  }
}
