/**
 * Reads the browser for capabilities.ts (Tykes World T2.3). Browser only.
 * Checks once per page load, with a throwaway context that is released at
 * once, and only when the world would otherwise be shown.
 */
import { canRunWorld, tierFor } from './capabilities.ts'
import type { Tier } from './types.ts'

export interface Detection {
  canRun: boolean
  tier: Tier
}

let cached: Detection | null = null

export function detectWorld(): Detection {
  if (cached !== null) return cached
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let webgl2 = false
  let maxTextureSize = 0
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (gl !== null) {
      webgl2 = true
      maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE))
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  } catch {
    webgl2 = false
  }
  const memory: unknown = Reflect.get(navigator, 'deviceMemory')
  cached = {
    canRun: canRunWorld({ webgl2, reducedMotion }),
    tier: tierFor({
      mobile: window.matchMedia('(pointer: coarse)').matches,
      cores: navigator.hardwareConcurrency || 4,
      memoryGb: typeof memory === 'number' ? memory : null,
      maxTextureSize,
    }),
  }
  return cached
}
