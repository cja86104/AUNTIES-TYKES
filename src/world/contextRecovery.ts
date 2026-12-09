/**
 * What to do when the GPU takes the WebGL context away (Tykes World T2.4).
 * Pure. Wait for the browser to give it back; if it does not within `waitMs`,
 * start again on a fresh canvas, up to `maxRecreates` times; after that the
 * world has failed and every window shows its plain fallback.
 */
export type RecoveryAction = 'wait' | 'resume' | 'recreate' | 'fail' | 'none'

export interface ContextRecovery {
  lost(now: number): RecoveryAction
  restored(): RecoveryAction
  tick(now: number): RecoveryAction
  readonly failed: boolean
}

export function createContextRecovery(options: { waitMs: number; maxRecreates: number }): ContextRecovery {
  let lostAt: number | null = null
  let recreates = 0
  let failed = false
  return {
    lost(now) {
      if (failed) return 'fail'
      lostAt = now
      return 'wait'
    },
    restored() {
      if (failed) return 'fail'
      lostAt = null
      return 'resume'
    },
    tick(now) {
      if (failed || lostAt === null || now - lostAt < options.waitMs) return 'none'
      lostAt = null
      if (recreates < options.maxRecreates) {
        recreates += 1
        return 'recreate'
      }
      failed = true
      return 'fail'
    },
    get failed() {
      return failed
    },
  }
}
