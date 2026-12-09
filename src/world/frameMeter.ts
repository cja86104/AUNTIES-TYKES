/**
 * Frame-time meter for `?meter=1` and the T2.5 / T7.2 numbers (Tykes World
 * T2.3). Pure: the host feeds it the time between frames. Keeps the latest
 * `capacity` frames; a frame time of 0 or less, not a number, or over a
 * second (a hidden tab, a clock jump) is ignored.
 */
export interface FrameStats {
  frames: number
  medianMs: number
  p95Ms: number
}

export interface FrameMeter {
  add(ms: number): void
  stats(): FrameStats
  reset(): void
}

export function createFrameMeter(capacity = 600): FrameMeter {
  let samples: number[] = []
  return {
    add(ms) {
      if (!Number.isFinite(ms) || ms <= 0 || ms > 1000) return
      samples.push(ms)
      if (samples.length > capacity) samples = samples.slice(samples.length - capacity)
    },
    stats() {
      if (samples.length === 0) return { frames: 0, medianMs: 0, p95Ms: 0 }
      const sorted = [...samples].sort((a, b) => a - b)
      const n = sorted.length
      const median = n % 2 === 1 ? (sorted[(n - 1) / 2] ?? 0) : ((sorted[n / 2 - 1] ?? 0) + (sorted[n / 2] ?? 0)) / 2
      const p95 = sorted[Math.min(n - 1, Math.ceil(0.95 * n) - 1)] ?? 0
      return { frames: n, medianMs: median, p95Ms: p95 }
    },
    reset() {
      samples = []
    },
  }
}
