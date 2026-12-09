/**
 * The governor (Tykes World T2.3): if frames run late, it halves the
 * particles, down to a quarter. It never touches the scene itself. Pure: the
 * host reports each frame time and reads `scale`.
 *
 * Judged a window of frames at a time, by the window's median. Late means a
 * median over 115 % of the budget; on time means under 70 %. Coming back up
 * takes three on-time windows in a row, so it does not flicker.
 */
export const GOVERNOR_FLOOR = 0.25

export interface Governor {
  report(frameMs: number): void
  readonly scale: number
}

export function createGovernor(options: { budgetMs: number; windowFrames: number }): Governor {
  let scale = 1
  let window: number[] = []
  let goodWindows = 0
  return {
    report(frameMs) {
      if (!Number.isFinite(frameMs) || frameMs <= 0) return
      window.push(frameMs)
      if (window.length < options.windowFrames) return
      const sorted = [...window].sort((a, b) => a - b)
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0
      window = []
      if (median > options.budgetMs * 1.15) {
        scale = Math.max(GOVERNOR_FLOOR, scale / 2)
        goodWindows = 0
      } else if (median < options.budgetMs * 0.7) {
        goodWindows += 1
        if (goodWindows >= 3 && scale < 1) {
          scale = Math.min(1, scale * 2)
          goodWindows = 0
        }
      } else {
        goodWindows = 0
      }
    },
    get scale() {
      return scale
    },
  }
}
