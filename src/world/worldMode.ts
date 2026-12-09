/**
 * Whether the world shows (Tykes World T1.6). Pure; the React hooks gather the
 * inputs. Order: a device that cannot run it never shows it; then `?world=0|1`
 * in the address; then the choice remembered for this visit; then the side's
 * default. Anything other than '0' or '1' counts as no answer.
 */
import { WORLD_DEFAULTS } from './config.ts'
import type { Side } from './types.ts'

export interface WorldModeInput {
  /** False during the first render, so the server-free first paint never flips. */
  hydrated: boolean
  /** The `world` query parameter, or null. */
  flag: string | null
  /** The value stored under WORLD_STORAGE_KEY, or null. */
  stored: string | null
  side: Side
  /** WebGL2 is available and the visitor has not asked for reduced motion. */
  canRun: boolean
}

function answer(value: string | null): boolean | null {
  return value === '1' ? true : value === '0' ? false : null
}

export function worldModeFrom(input: WorldModeInput): boolean {
  if (!input.hydrated || !input.canRun) return false
  return answer(input.flag) ?? answer(input.stored) ?? WORLD_DEFAULTS[input.side]
}

/**
 * Whether to offer the "Plain view" switch: only where the world can run, and
 * only once the side is approved or the world is on for this visit (so an
 * unapproved world is never advertised to visitors; ?world=1 reveals it).
 */
export function plainToggleVisible(input: { canRun: boolean; defaultOn: boolean; modeOn: boolean }): boolean {
  return input.canRun && (input.defaultOn || input.modeOn)
}
