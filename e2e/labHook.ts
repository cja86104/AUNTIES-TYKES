/**
 * The world lab's debug hook, as the e2e tests see it (src/world/lab/WorldLab.tsx
 * puts the host's HostDebug on window.__world).
 */
export interface LabHook {
  readonly ready: boolean
  readonly contexts: number
  readonly frames: number
  readonly status: string
  readonly readyMs: number
  readonly photo: 'loading' | 'shown' | 'missing'
  probe(nx: number, ny: number): [number, number, number, number]
  pixels(nx: number, ny: number, width: number, height: number): number[]
  anchor(name: string): [number, number] | null
  glError(): number
  loseContext(): void
  restoreContext(): void
  meter(): { frames: number; medianMs: number; p95Ms: number }
  work(): { frames: number; medianMs: number; p95Ms: number }
}

declare global {
  interface Window {
    __world?: LabHook
  }
}
