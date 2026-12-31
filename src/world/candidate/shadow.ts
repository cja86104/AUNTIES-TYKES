/**
 * The sun's shadow map: where it looks from, and when it must be drawn again
 * (blueprint Phase 2). CANDIDATE ONLY. Pure.
 *
 * One orthographic map covers the front yard and the front of the house. The
 * yard stands still and the sun moves a quarter of a degree a minute, so the
 * map is redrawn only when something that casts a shadow has really changed.
 */
import { RENDER_STATE_LENGTH } from '../renderState.ts'
import type { Tier, Vec3 } from '../types.ts'

/** Shadows fall on what is inside this box: the front wall, the lawn, the drive, the walk. */
export const RECEIVERS = { min: [-13.5, 0, -1.5] as Vec3, max: [12.5, 3.9, 12.6] as Vec3 } as const
/** Anything inside this box can cast one, the tall trees behind included. */
export const CASTERS = { min: [-18, 0, -17] as Vec3, max: [16, 14, 15] as Vec3 } as const

/** Map size in texels, each way. */
export const SHADOW_SIZE: Readonly<Record<Tier, number>> = Object.freeze({ low: 1024, mid: 2048, high: 2048 })

/** The sun's height (as the y of its unit vector) where shadows start to show, and where they are full. */
export const SHADOW_FADE = { from: 0.035, to: 0.14 } as const

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function unit(a: Vec3): Vec3 {
  const length = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}

function range(box: { min: Vec3; max: Vec3 }, axis: Vec3): [number, number] {
  let low = Infinity
  let high = -Infinity
  for (const x of [box.min[0], box.max[0]]) {
    for (const y of [box.min[1], box.max[1]]) {
      for (const z of [box.min[2], box.max[2]]) {
        const at = dot([x, y, z], axis)
        low = Math.min(low, at)
        high = Math.max(high, at)
      }
    }
  }
  return [low, high]
}

/**
 * World to shadow-map clip space for a sun toward `sun` (unit, y up). The map
 * is fitted to RECEIVERS side to side, and reaches back to every caster.
 */
export function shadowMatrix(sun: Vec3): Float32Array {
  const forward = unit(sun)
  const right = unit(cross(Math.abs(forward[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0], forward))
  const up = cross(forward, right)
  const [x0, x1] = range(RECEIVERS, right)
  const [y0, y1] = range(RECEIVERS, up)
  const [casterLow, casterHigh] = range(CASTERS, forward)
  const near = casterHigh + 0.5
  const far = Math.min(range(RECEIVERS, forward)[0], casterLow) - 0.5
  const [sx, sy, sz] = [2 / (x1 - x0), 2 / (y1 - y0), -2 / (near - far)]
  return new Float32Array([
    right[0] * sx, up[0] * sy, forward[0] * sz, 0,
    right[1] * sx, up[1] * sy, forward[1] * sz, 0,
    right[2] * sx, up[2] * sy, forward[2] * sz, 0,
    -(x0 + x1) / (x1 - x0), -(y0 + y1) / (y1 - y0), (near + far) / (near - far), 1,
  ])
}

/** How strongly shadows show, 0 to 1: gone as the sun reaches the horizon, before they stretch without end. */
export function shadowStrength(sun: Vec3): number {
  const t = Math.max(0, Math.min(1, (sun[1] - SHADOW_FADE.from) / (SHADOW_FADE.to - SHADOW_FADE.from)))
  return t * t * (3 - 2 * t)
}

/** Slots of the packed render state (renderState.ts) that change what casts a shadow. */
const SUN = [12, 13, 14] as const
const LEAF = 23
const BLOSSOM = 26
const MAILBOX = 27
const DOOR = 36

/** A tenth of a degree of sun: under a texel's move at the edge of the lawn for most of the day. */
const SUN_STEP = 0.0017

/** Whether the map drawn for `before` is out of date for `now`. */
export function shadowStale(before: Float32Array | null, now: Float32Array): boolean {
  if (before === null || before.length !== RENDER_STATE_LENGTH) return true
  const moved = (slot: number): number => Math.abs((now[slot] ?? 0) - (before[slot] ?? 0))
  return (
    Math.hypot(...SUN.map(moved)) > SUN_STEP ||
    moved(DOOR) > 0.0005 ||
    moved(LEAF) > 0.004 ||
    moved(24) > 0.004 || // autumn flower and grass changes
    moved(25) > 0.004 || // fallen leaves under snow
    moved(BLOSSOM) > 0.004 ||
    moved(MAILBOX) > 0.5
  )
}

/** The sun's direction out of the packed render state. */
export function sunOf(state: Float32Array): Vec3 {
  return [state[SUN[0]] ?? 0, state[SUN[1]] ?? 0, state[SUN[2]] ?? 0]
}
