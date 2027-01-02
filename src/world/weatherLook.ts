/**
 * What live weather does to the Yard (blueprint §06A). Pure.
 *
 * The calendar's sky, season and particles come in and are adjusted; none of
 * them is recalculated here. With no weather everything comes back unchanged.
 */
import { mix } from './palette.ts'
import { PARTICLE_BUDGET, type ParticleKind } from './particles.ts'
import type { RenderState, Rgb, SkyState, Tier } from './types.ts'
import type { Shown, Weather } from './weather.ts'

/** The lab's named states (`weather=`). `none` is the absence of a reading, not one of these. */
export const LAB_WEATHER = {
  clear: { cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.1 },
  cloudy: { cloud: 0.45, rain: 0, snow: 0, fog: 0, wind: 0.25 },
  overcast: { cloud: 1, rain: 0, snow: 0, fog: 0, wind: 0.25 },
  drizzle: { cloud: 0.85, rain: 0.18, snow: 0, fog: 0, wind: 0.15 },
  rain: { cloud: 0.95, rain: 0.65, snow: 0, fog: 0, wind: 0.35 },
  storm: { cloud: 1, rain: 1, snow: 0, fog: 0, wind: 0.85 },
  snow: { cloud: 0.95, rain: 0, snow: 0.65, fog: 0, wind: 0.2 },
  mixed: { cloud: 0.95, rain: 0.28, snow: 0.28, fog: 0, wind: 0.3 },
  fog: { cloud: 1, rain: 0, snow: 0, fog: 0.9, wind: 0.05 },
} as const satisfies Record<string, Weather>

const gray = (c: Rgb): Rgb => {
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return [y, y, y]
}
const times = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]

/**
 * The sky under this weather. The sun's strength is left alone: the porch
 * light, the string lights and the motes read it, so dimming it here would
 * switch the porch light on at noon. The shaders dim the direct sun instead.
 */
export function weatherSky(sky: SkyState, w: Shown): SkyState {
  if (w.known === 0) return sky
  const { cloud } = w
  // A fair-weather sky stays blue between its clouds; only a closed one goes gray.
  const closed = cloud * cloud * (3 - 2 * cloud) * cloud
  const heavy = Math.max(w.rain, 0.6 * w.snow)
  // One soft gray with a little of the sky's own color left in it, darker as the rain gets heavier.
  const cover = times(mix(gray(mix(sky.top, sky.horizon, 0.6)), sky.top, 0.2 + 0.4 * sky.stars), 0.94 - 0.2 * heavy)
  const top = mix(sky.top, times(cover, 0.9), 0.88 * closed)
  const horizon = mix(sky.horizon, cover, 0.8 * closed)
  return {
    ...sky,
    top: mix(top, horizon, 0.7 * w.fog),
    horizon,
    // Things fade into the sky behind them.
    fog: mix(sky.fog, horizon, Math.max(0.85 * closed, w.fog)),
    stars: sky.stars * (1 - cloud) ** 2 * (1 - w.fog),
    ambientIntensity: Math.max(Math.min(sky.ambientIntensity, 0.38), sky.ambientIntensity * (1 - 0.12 * heavy)),
  }
}

/** Apply weather-driven snow coverage to the existing scene and shadow masks. */
export function weatherScene(calendar: RenderState, w: Shown): RenderState {
  return { ...calendar, season: { ...calendar.season, snow: w.snow }, sky: weatherSky(calendar.sky, w) }
}

/** Where fog starts and is full: the far hills go first, and nothing at the step is touched. */
export function fogFor(base: readonly [number, number], w: Shown): [number, number] {
  // Falling rain and snow veil the distance a little too.
  const veil = Math.min(1, w.fog + 0.3 * w.rain + 0.4 * w.snow)
  return [base[0] + (7 - base[0]) * veil, base[1] + (42 - base[1]) * veil]
}

/** How far leaves, grass and curtains move: 1 is the calendar yard's own breeze. */
export function breezeFor(w: Shown): number {
  return 1 + w.known * (0.45 + 2 * w.wind - 1)
}

/** How many of each thing to draw. Together never more than the tier's budget times the governor's `scale`. */
export function falling(
  counts: Readonly<Record<ParticleKind, number>>,
  w: Shown,
  tier: Tier,
  scale: number,
): { seasonal: Readonly<Record<ParticleKind, number>>; rain: number; snow: number } {
  if (w.known === 0) return { seasonal: counts, rain: 0, snow: 0 }
  // Gone by a light rain, half gone in a drizzle.
  const dry = Math.max(0, 1 - w.rain / 0.3)
  const seasonal = {
    leaf: counts.leaf,
    petal: Math.floor(counts.petal * dry),
    // The live flakes below are the only falling snow.
    snow: 0,
    mote: Math.floor(counts.mote * dry),
    firefly: Math.floor(counts.firefly * dry),
  }
  const budget = PARTICLE_BUDGET[tier] * scale
  const room = Math.max(0, budget - Object.values(seasonal).reduce((a, b) => a + b, 0))
  // A square root: a drizzle is still visible, and a storm has somewhere to go.
  const rain = budget * Math.sqrt(w.rain)
  const snow = budget * 0.85 * Math.sqrt(w.snow)
  const fit = rain + snow > room ? room / (rain + snow) : 1
  return { seasonal, rain: Math.floor(rain * fit), snow: Math.floor(snow * fit) }
}
