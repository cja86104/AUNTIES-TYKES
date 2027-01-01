/**
 * Tykes World switches (T1.6). Every side stays off until the owner has seen
 * it on her own phone and said yes (spec §2, "built on the side"). Flipping a
 * side on is task T7.3.
 */
import type { Side } from './types.ts'

/** sessionStorage key for the visitor's choice, kept for the visit. */
export const WORLD_STORAGE_KEY = 'tykes:world'

/**
 * Live weather over the Yard (weather.ts). Set to false to turn it off: the
 * yard goes back to following only the calendar and the clock, and the site
 * stops asking /api/weather.
 */
export const LIVE_WEATHER = true

export const WORLD_DEFAULTS: Readonly<Record<Side, boolean>> = Object.freeze({
  landing: true,
  admin: false,
  parent: false,
})

/**
 * The landing's world (spec D4): 'a' replaces only the hero photo card; 'b'
 * fills the hero and walks up to the door on scroll. Chris prefers 'b'
 * (2026-12-05); the owner makes the final pick at gate L. `?variant=a` or
 * `?variant=b` previews either whatever this says.
 */
export const LANDING_VARIANT: 'a' | 'b' = 'b'
