/**
 * Falling leaves, petals, snow, dust motes and fireflies (Tykes World T2.3).
 * Pure: this decides how many of each and where they start. The GPU moves
 * them from phase, speed and time, so there is no per-frame CPU work.
 */
import { seeded } from './geometry.ts'
import type { SeasonState, SkyState, Tier, Vec3 } from './types.ts'

export const PARTICLE_KINDS = ['leaf', 'petal', 'snow', 'mote', 'firefly'] as const
export type ParticleKind = (typeof PARTICLE_KINDS)[number]

/** Total particles per tier (provisional; T2.5 measures them on the iPhone). */
export const PARTICLE_BUDGET: Readonly<Record<Tier, number>> = Object.freeze({ low: 150, mid: 300, high: 600 })

/** Floats per particle: x, y, z, phase, speed, size, colorIndex. */
export const PARTICLE_STRIDE = 7

/** How many of each kind, for this moment and device. Never over the tier budget. */
export function particleCounts(season: SeasonState, sky: SkyState, tier: Tier): Readonly<Record<ParticleKind, number>> {
  const budget = PARTICLE_BUDGET[tier]
  const wanted: Record<ParticleKind, number> = {
    // Leaves fall while a turned canopy is still on the tree.
    leaf: season.leaf > 0 && season.turn > 0.3 ? budget * 0.3 * season.turn * Math.min(1, season.leaf * 2 + 0.2) : 0,
    petal: budget * 0.25 * season.blossom,
    snow: 0, // Falling snow is drawn only by the live-weather pass.
    mote: budget * 0.06 * sky.sunIntensity,
    firefly: season.name === 'summer' ? budget * 0.2 * sky.stars : 0,
  }
  const total = PARTICLE_KINDS.reduce((n, kind) => n + wanted[kind], 0)
  const scale = total > budget ? budget / total : 1
  const counts = {} as Record<ParticleKind, number>
  for (const kind of PARTICLE_KINDS) counts[kind] = Math.floor(wanted[kind] * scale)
  return counts
}

/** Speed range (units per second) and size range per kind. */
const MOTION: Readonly<Record<ParticleKind, { speed: [number, number]; size: [number, number] }>> = {
  leaf: { speed: [0.35, 0.8], size: [0.09, 0.15] },
  petal: { speed: [0.2, 0.45], size: [0.05, 0.08] },
  snow: { speed: [0.25, 0.55], size: [0.04, 0.08] },
  mote: { speed: [0.05, 0.15], size: [0.02, 0.035] },
  firefly: { speed: [0.3, 0.9], size: [0.05, 0.08] },
}

const KIND_SEED: Readonly<Record<ParticleKind, number>> = { leaf: 11, petal: 23, snow: 37, mote: 41, firefly: 53 }

/** Starting places for `count` particles of `kind`, inside `bounds`. */
export function particleLayout(
  kind: ParticleKind,
  count: number,
  seed: number,
  bounds: { min: Vec3; max: Vec3 },
): Float32Array {
  const random = seeded(seed * 97 + KIND_SEED[kind])
  const { speed, size } = MOTION[kind]
  const out = new Float32Array(Math.max(0, Math.floor(count)) * PARTICLE_STRIDE)
  const span = (axis: 0 | 1 | 2) => bounds.min[axis] + random() * (bounds.max[axis] - bounds.min[axis])
  for (let i = 0; i < out.length / PARTICLE_STRIDE; i += 1) {
    const o = i * PARTICLE_STRIDE
    out[o] = span(0)
    out[o + 1] = span(1)
    out[o + 2] = span(2)
    out[o + 3] = random()
    out[o + 4] = speed[0] + random() * (speed[1] - speed[0])
    out[o + 5] = size[0] + random() * (size[1] - size[0])
    out[o + 6] = Math.min(2, Math.floor(random() * 3))
  }
  return out
}
