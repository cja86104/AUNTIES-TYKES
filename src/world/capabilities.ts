/**
 * What a device can run (Tykes World T2.3). Pure: `detect.ts` reads the
 * browser and passes the facts in.
 */
import type { Tier } from './types.ts'

export interface DeviceFacts {
  mobile: boolean
  /** navigator.hardwareConcurrency */
  cores: number
  /** navigator.deviceMemory where the browser gives it (not Safari), else null. */
  memoryGb: number | null
  /** gl.MAX_TEXTURE_SIZE */
  maxTextureSize: number
}

/** The world shows only with WebGL2 and when the visitor has not asked for less motion. */
export function canRunWorld(facts: { webgl2: boolean; reducedMotion: boolean }): boolean {
  return facts.webgl2 && !facts.reducedMotion
}

export function tierFor(device: DeviceFacts): Tier {
  if (device.maxTextureSize < 4096) return 'low'
  if (device.mobile) {
    if (device.cores <= 4 || (device.memoryGb !== null && device.memoryGb <= 3)) return 'low'
    return 'mid'
  }
  return device.cores >= 8 ? 'high' : 'mid'
}

/** Device pixel ratio cap per tier, so a phone never draws 3× for a small window. */
export const MAX_DPR: Readonly<Record<Tier, number>> = Object.freeze({ low: 1.5, mid: 2, high: 2 })
