/**
 * 4×4 matrices for the world camera (Tykes World T2.1). Column-major
 * Float32Array, as WebGL expects. Pure.
 */
import type { Vec3 } from './types.ts'

/** Where the world is looked at from. `fov` is the vertical field of view in degrees. */
export interface Camera {
  eye: Vec3
  target: Vec3
  fov: number
  /**
   * Off-centre lens, in screen halves: 0.3 moves the picture 15 % of the width
   * right. Frames the scene beside a text panel without turning the camera.
   */
  shiftX?: number
  shiftY?: number
  /**
   * On a screen narrower than this width ÷ height (a phone held upright), the
   * view widens so it takes in as much side to side as it would at this
   * shape, up to MAX_FOV. Unset: the vertical field of view never changes.
   */
  fitAspect?: number
}

/** The widest a fitted view goes, in degrees (vertical). */
export const MAX_FOV = 80

/** The vertical field of view actually used at `aspect` (see Camera.fitAspect). */
export function effectiveFov(camera: Camera, aspect: number): number {
  const fit = camera.fitAspect
  if (fit === undefined || !(aspect > 0) || aspect >= fit) return camera.fov
  const half = Math.atan((Math.tan((camera.fov * Math.PI) / 360) * fit) / aspect)
  return Math.min(MAX_FOV, Math.max(camera.fov, (half * 360) / Math.PI))
}

/** Homogeneous clip-space or view-space point. */
export type Vec4 = readonly [number, number, number, number]

const NEAR = 0.1
const FAR = 200

export function perspective(fovDeg: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360)
  const out = new Float32Array(16)
  out[0] = f / aspect
  out[5] = f
  out[10] = (far + near) / (near - far)
  out[11] = -1
  out[14] = (2 * far * near) / (near - far)
  return out
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
function normalize(a: Vec3): Vec3 {
  const length = Math.hypot(a[0], a[1], a[2])
  return length === 0 ? [0, 0, 0] : [a[0] / length, a[1] / length, a[2] / length]
}

/** View matrix: the eye at the origin looking down -z, with +y up. */
export function lookAt(eye: Vec3, target: Vec3): Float32Array {
  const z = normalize(sub(eye, target))
  const x = normalize(cross([0, 1, 0], z))
  const y = cross(z, x)
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ])
}

/** a × b (apply b first, then a). */
export function multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16)
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0
      for (let k = 0; k < 4; k += 1) sum += (a[k * 4 + row] ?? 0) * (b[column * 4 + k] ?? 0)
      out[column * 4 + row] = sum
    }
  }
  return out
}

export function transformPoint(m: Float32Array, p: Vec3): Vec4 {
  const at = (i: number) => m[i] ?? 0
  return [
    at(0) * p[0] + at(4) * p[1] + at(8) * p[2] + at(12),
    at(1) * p[0] + at(5) * p[1] + at(9) * p[2] + at(13),
    at(2) * p[0] + at(6) * p[1] + at(10) * p[2] + at(14),
    at(3) * p[0] + at(7) * p[1] + at(11) * p[2] + at(15),
  ]
}

export function viewProjectionFor(camera: Camera, aspect: number): Float32Array {
  const projection = perspective(effectiveFov(camera, aspect), aspect, NEAR, FAR)
  // clip.x += shiftX · clip.w (and y): the lens shift.
  projection[8] = -(camera.shiftX ?? 0)
  projection[9] = -(camera.shiftY ?? 0)
  return multiply(projection, lookAt(camera.eye, camera.target))
}
