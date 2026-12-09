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
 * The landing's walk up to the door (variant B): from the driveway entrance,
 * past the lawn sign, then across to the step under her striped awning.
 */
export const YARD_KEYFRAMES: readonly { at: number; eye: Vec3; target: Vec3 }[] = [
  { at: 0, eye: [8.5, 2.15, 13.1], target: [1.5, 1.75, 3.5] },
  { at: 0.6, eye: [5.8, 1.85, 9.1], target: [0.8, 1.55, 3.6] },
  { at: 1, eye: [1.15, 1.65, 7.85], target: [-0.35, 1.32, 3.6] },
]

const YARD_FOV = 38

const smooth = (t: number): number => t * t * (3 - 2 * t)
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** The yard camera at `progress` (0 to 1, clamped), easing through each keyframe. */
export function yardCamera(progress: number): Camera {
  const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1)
  for (let i = 0; i < YARD_KEYFRAMES.length - 1; i += 1) {
    const from = YARD_KEYFRAMES[i]
    const to = YARD_KEYFRAMES[i + 1]
    if (from === undefined || to === undefined || p > to.at) continue
    const t = smooth((p - from.at) / (to.at - from.at))
    return { eye: lerp(from.eye, to.eye, t), target: lerp(from.target, to.target, t), fov: YARD_FOV }
  }
  const last = YARD_KEYFRAMES[YARD_KEYFRAMES.length - 1]
  return { eye: last?.eye ?? [0, 2, 10], target: last?.target ?? [0, 1, 0], fov: YARD_FOV }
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
