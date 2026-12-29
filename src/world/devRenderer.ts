/**
 * DEVELOPMENT ONLY. Lets the world lab put the Yard upgrade's renderer in the
 * one world host (blueprint Phase 2) without a second canvas or context.
 * WorldHost.ts reads it behind `import.meta.env.DEV`, so production builds
 * drop this file and always use renderer.ts.
 */
import type { WorldRenderer } from './renderer.ts'
import type { Tier } from './types.ts'

export type RendererMaker = (canvas: HTMLCanvasElement, tier: Tier) => WorldRenderer

let maker: RendererMaker | null = null

export function setDevRenderer(next: RendererMaker | null): void {
  maker = next
}

export function devRenderer(): RendererMaker | null {
  return maker
}
