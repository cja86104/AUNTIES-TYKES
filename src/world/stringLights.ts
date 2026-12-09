/**
 * The Yard's string lights (2026-12-09, the owner's request): little bulbs
 * along the eaves and the ridge, round the door, the bay and the triple
 * window, up the carport post, through her maple, over the bushes and round
 * the yard sign. They show 12-01 through 01-06 (season.ts `lights`) and
 * twinkle, glowing brighter as the light goes. Pure.
 *
 * Bulbs are points drawn by the particle program (no scene geometry), laid
 * out in the particle stride: x, y, z, phase, speed, size, colorIndex.
 */
import { seeded } from './geometry.ts'
import { PARTICLE_STRIDE } from './particles.ts'
import { PALETTE } from './palette.ts'
import type { Rgb, Vec3 } from './types.ts'

/** The bulb colors, by colorIndex. */
export const BULB_COLORS: readonly Rgb[] = Object.freeze([
  PALETTE.bulbWhite,
  PALETTE.bulbRed,
  PALETTE.bulbGold,
  PALETTE.bulbBlue,
  PALETTE.bulbPink,
  PALETTE.bulbGreen,
])

/** Every other bulb is warm white; the colors take turns between them. */
const PATTERN = [0, 1, 0, 2, 0, 3, 0, 4, 0, 5] as const

/** Bulb size in world units (the point's diameter). */
export const BULB_SIZE = 0.16

/** Collects bulbs in order; each gets the next color in the pattern and a twinkle of its own. */
export class LightString {
  private readonly data: number[] = []
  private readonly random: () => number
  private count = 0

  constructor(seed: number) {
    this.random = seeded(seed)
  }

  bulb(at: Vec3): void {
    const color = PATTERN[this.count % PATTERN.length] ?? 0
    // Neighbours sit a quarter-turn apart so the string ripples, never blinks as one.
    const phase = ((this.count % 4) / 4 + this.random() * 0.12) % 1
    const speed = 1.6 + this.random() * 0.9
    this.data.push(at[0], at[1], at[2], phase, speed, BULB_SIZE, color)
    this.count += 1
  }

  /** Bulbs every `spacing` along a straight run, both ends included; `sag` scallops them down between hooks `hook` apart. */
  line(from: Vec3, to: Vec3, spacing: number, sag = 0, hook = 1.2): void {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
    const steps = Math.max(1, Math.round(length / spacing))
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps
      const along = t * length
      const dip = sag * Math.sin((Math.PI * (along % hook)) / hook)
      this.bulb([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - dip, from[2] + (to[2] - from[2]) * t])
    }
  }

  /** Bulbs round a closed path (corners in order), every `spacing`. */
  loop(corners: readonly Vec3[], spacing: number): void {
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % corners.length]
      if (to === undefined) return
      const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
      const steps = Math.max(1, Math.round(length / spacing))
      for (let k = 0; k < steps; k += 1) {
        const t = k / steps
        this.bulb([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t])
      }
    })
  }

  /** Bulbs wound round an upright from `base` up `height`, `radius` out, one every `rise` of height. */
  spiral(base: Vec3, height: number, radius: number, rise: number, turnPerBulb = 0.95): void {
    const steps = Math.max(1, Math.floor(height / rise))
    for (let i = 0; i <= steps; i += 1) {
      const a = i * turnPerBulb
      this.bulb([base[0] + Math.cos(a) * radius, base[1] + i * rise, base[2] + Math.sin(a) * radius])
    }
  }

  /** Bulbs wound round a slanted limb from `from` to `to`, `radius` out. */
  wrap(from: Vec3, to: Vec3, radius: number, spacing: number): void {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
    const steps = Math.max(1, Math.round(length / spacing))
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps
      const a = i * 1.7
      this.bulb([
        from[0] + (to[0] - from[0]) * t + Math.cos(a) * radius,
        from[1] + (to[1] - from[1]) * t + Math.abs(Math.sin(a)) * radius * 0.6,
        from[2] + (to[2] - from[2]) * t + Math.sin(a) * radius,
      ])
    }
  }

  /** Bulbs draped over a squashed round bush: a ring near its top and one round its middle. */
  drape(center: Vec3, radius: number, squash: number): void {
    for (const [lift, out, share] of [[0.55, 0.88, 0.55], [0.05, 1.1, 1]] as const) {
      const n = Math.max(4, Math.round(radius * 14 * share))
      const offset = this.random() * Math.PI * 2
      for (let k = 0; k < n; k += 1) {
        const a = offset + (k / n) * Math.PI * 2
        this.bulb([center[0] + Math.cos(a) * radius * out, center[1] + radius * squash * lift, center[2] + Math.sin(a) * radius * out])
      }
    }
  }

  done(): Float32Array {
    return new Float32Array(this.data)
  }

  get size(): number {
    return this.data.length / PARTICLE_STRIDE
  }
}
