/**
 * The world cameras (Tykes World T2.1, T3.1). Pure.
 */
import type { Camera } from './matrix.ts'
import type { Layout, Vec3 } from './types.ts'

export type { Camera } from './matrix.ts'

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x)

/**
 * Nudges the eye by the pointer (px, py in -1..1) for a sense of depth: at most
 * `amount` units in any direction (0.4 by default). The target never moves,
 * so the scene stays framed.
 */
export function withParallax(camera: Camera, px: number, py: number, amount = 0.4): Camera {
  let dx = clamp(px, -1, 1) * amount
  let dy = clamp(py, -1, 1) * amount
  const length = Math.hypot(dx, dy)
  if (length > amount && length > 0) {
    dx *= amount / length
    dy *= amount / length
  }
  return { ...camera, eye: [camera.eye[0] + dx, camera.eye[1] + dy, camera.eye[2]] }
}

/**
 * The landing's walk up to the door (variant B): along the sidewalk, into the driveway,
 * past the lawn sign, then across to the step under her striped awning.
 */
export const YARD_KEYFRAMES: readonly { at: number; eye: Vec3; target: Vec3 }[] = [
  { at: 0, eye: [15, 1.75, 11.6], target: [1.2, 1.4, 4.1] },
  { at: 0.35, eye: [8.6, 1.7, 11.2], target: [3.0, 1.1, 4.2] },
  { at: 0.6, eye: [7.0, 1.68, 7.7], target: [0.6, 1.0, 4.6] },
  { at: 1, eye: [-0.4, 1.6, 6.3], target: [-0.6, 1.27, 3.6] },
]

const YARD_FOV = 38

/** The walk's views stay at least as wide as on a 1 : 1 screen (matrix.ts fitAspect). */
const WALK_FIT_ASPECT = 1

// Cubic interpolation keeps the visitor moving through each turn.
function curve(a: Vec3, b: Vec3, c: Vec3, d: Vec3, t: number): Vec3 {
  const axis = (k: 0 | 1 | 2) => {
    const startSlope = (c[k] - a[k]) / 2
    const endSlope = (d[k] - b[k]) / 2
    const delta = c[k] - b[k]
    return b[k] + t * (startSlope + t * (3 * delta - 2 * startSlope - endSlope + t * (startSlope + endSlope - 2 * delta)))
  }
  return [axis(0), axis(1), axis(2)]
}

/** The yard camera at `progress` (0 to 1, clamped), easing through each keyframe. */
export function yardCamera(progress: number): Camera {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1)
  for (let i = 0; i < YARD_KEYFRAMES.length - 1; i += 1) {
    const from = YARD_KEYFRAMES[i]
    const to = YARD_KEYFRAMES[i + 1]
    if (from === undefined || to === undefined || p > to.at) continue
    const t = (p - from.at) / (to.at - from.at)
    const prev = YARD_KEYFRAMES[i - 1] ?? from
    const next = YARD_KEYFRAMES[i + 2] ?? to
    return {
      eye: curve(prev.eye, from.eye, to.eye, next.eye, t),
      target: curve(prev.target, from.target, to.target, next.target, t),
      fov: 48,
      // The walk fills a phone held upright too: keep the yard sign and the house in view.
      fitAspect: WALK_FIT_ASPECT,
    }
  }
  const last = YARD_KEYFRAMES[YARD_KEYFRAMES.length - 1]
  return { eye: last?.eye ?? [0, 2, 10], target: last?.target ?? [0, 1, 0], fov: YARD_FOV, fitAspect: WALK_FIT_ASPECT }
}

/**
 * Where the yard camera rests in each layout. The office and the cubby add
 * their own when their scenes are built (T4.1, T5.1).
 */
export function restCamera(scene: 'yard', layout: Layout): Camera {
  switch (scene) {
    case 'yard':
      return layout === 'strip' ? { eye: [15, 4.5, 40], target: [-1.2, 2.6, 2], fov: 30 } : { eye: [13, 7, 38], target: [-1.2, 2.5, 2], fov: YARD_FOV }
  }
}
