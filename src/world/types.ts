/**
 * Shared types for Tykes World (plan docs/superpowers/plans/2026-11-21-tykes-world.md).
 * Types, plus one list (RENDER_FLAGS) that names the per-object flags.
 */

/** A point or direction. */
export type Vec3 = readonly [number, number, number]

/** A color, each channel 0 to 1. */
export type Rgb = readonly [number, number, number]

export type SceneId = 'yard' | 'office' | 'cubby'

/** How much of the page the world takes: the whole hero, a panel, or a slim strip. */
export type Layout = 'full' | 'window' | 'strip'

/** Which door into the world: the public landing, the owner's console, or a family's portal. */
export type Side = 'landing' | 'admin' | 'parent'

/** How much the device can draw. */
export type Tier = 'low' | 'mid' | 'high'

export type SeasonName = 'spring' | 'summer' | 'autumn' | 'winter'

/** The season as the scene uses it. Every amount runs 0 to 1. */
export interface SeasonState {
  name: SeasonName
  /** How much canopy the tree still has. */
  leaf: number
  /** How far the canopy has turned from green to autumn colors. */
  turn: number
  /** Visual snow coverage on the roof, branches and ground; supplied by live weather. */
  snow: number
  /** Spring blossom on the tree. */
  blossom: number
  /** The string lights on the house, the tree, the bushes and the sign: 1 from 12-01 through 01-06, except an owner-requested early takedown. */
  lights: number
}

/** Whether the daycare is open, for the windows and the sign. */
export type OpenState = 'open' | 'closed' | 'early_close' | 'before_hours' | 'after_hours'

/** The moment in the daycare's own zone. */
export interface EasternNow {
  /** yyyy-MM-dd */
  date: string
  /** Minutes since Eastern midnight, 0 to 1439. */
  minutes: number
  /** 0 = Sunday … 6 = Saturday. */
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6
}

/** The light and sky for a moment (sky.ts). */
export interface SkyState {
  top: Rgb
  horizon: Rgb
  fog: Rgb
  /** Unit vector toward the sun; y is up. */
  sunDir: Vec3
  sunColor: Rgb
  sunIntensity: number
  ambient: Rgb
  ambientIntensity: number
  /** 0 by day, 1 in full night. */
  stars: number
  /** How brightly the windows glow, 0 to 1. */
  windowGlow: number
}

/** Named one-off objects whose look follows the app's state, 0 to 1 each. */
export const RENDER_FLAGS = [
  'mailboxFlag',
  'papers',
  'lamp',
  'backpack0',
  'backpack1',
  'backpack2',
  'backpack3',
  'backpack4',
  'backpack5',
  'door',
] as const

export type RenderFlag = (typeof RENDER_FLAGS)[number]

/** Everything the shaders need about the moment: sky, season, sign, objects. */
export interface RenderState {
  sky: SkyState
  season: SeasonState
  open: OpenState
  /** Unknown names are ignored. */
  flags: Readonly<Record<string, number>>
}
