import { yardCamera } from '../camera.ts'
import type { Camera } from '../matrix.ts'
import type { Tier } from '../types.ts'

/** Leave room for both signs on portrait screens, then return to the original turn. */
export function journeyCamera(progress: number, portrait: boolean): Camera {
  const view = yardCamera(progress)
  if (!portrait || progress >= 0.32) return view
  // The phone already hits MAX_FOV. Pan slightly toward the lawn instead.
  const t = Math.max(0, progress / 0.32)
  const [x, y, z] = view.target
  return { ...view, target: [x, y, z + 0.94 * (1 - t * t * (3 - 2 * t))] }
}

/** Calendar days from the Eastern clock, independent of DST and browser zone. */
export function chalkDay(date: string) {
  const day = Date.parse(date + 'T00:00:00Z') / 86400000 + 3
  const week = Math.floor(day / 7)
  return { week, age: day - 7 * week }
}

/** Two brief, disjoint windows on elapsed time. Scroll can only attenuate them. */
export function discovery(seconds: number, tier: Tier, reduced: boolean) {
  if (reduced || tier === 'low') return 0
  const t = seconds % (tier === 'high' ? 30 : 45)
  if (t >= 3 && t < 7) return Math.sin((t - 3) * Math.PI / 4) ** 2
  if (t > 15 && t < 18) return -(Math.sin((t - 15) * Math.PI / 3) ** 2)
  return 0
}
