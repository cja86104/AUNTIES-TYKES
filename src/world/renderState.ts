/**
 * Packs the moment into the uniform block the shaders read (Tykes World T2.2).
 * Pure. The order below is the contract with shaders.ts: ten vec4s.
 *
 *   0  top.rgb,      stars
 *   1  horizon.rgb,  windowGlow
 *   2  fog.rgb,      sunIntensity
 *   3  sunDir.xyz,   ambientIntensity
 *   4  sunColor.rgb, sign (open 1, early close 0.5, otherwise 0)
 *   5  ambient.rgb,  leaf
 *   6  turn, snow, blossom, mailboxFlag
 *   7  papers, lamp, backpack0, backpack1
 *   8  backpack2, backpack3, backpack4, backpack5
 *   9  door (0 shut … 1 open), unused, unused, unused
 */
import type { OpenState, RenderState } from './types.ts'

export const RENDER_STATE_LENGTH = 40

const SIGN: Readonly<Record<OpenState, number>> = {
  open: 1,
  early_close: 0.5,
  closed: 0,
  before_hours: 0,
  after_hours: 0,
}

export function packRenderState(state: RenderState): Float32Array {
  const { sky, season } = state
  const flag = (name: string): number => {
    const value = state.flags[name]
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
  }
  return new Float32Array([
    ...sky.top, sky.stars,
    ...sky.horizon, sky.windowGlow,
    ...sky.fog, sky.sunIntensity,
    ...sky.sunDir, sky.ambientIntensity,
    ...sky.sunColor, SIGN[state.open],
    ...sky.ambient, season.leaf,
    season.turn, season.snow, season.blossom, flag('mailboxFlag'),
    flag('papers'), flag('lamp'), flag('backpack0'), flag('backpack1'),
    flag('backpack2'), flag('backpack3'), flag('backpack4'), flag('backpack5'),
    flag('door'), 0, 0, 0,
  ])
}
