/**
 * When to create, keep and destroy the one WebGL context (Tykes World T2.4).
 * Pure. App.tsx remounts a layout's whole subtree on every navigation, so a
 * window goes away and a new one appears a moment later; the grace period
 * means that gap never costs a new context.
 */
export type HostAction = 'create' | 'attach' | 'detach' | 'destroy' | 'none'

export interface Lifecycle {
  acquire(now: number): HostAction
  release(now: number): HostAction
  tick(now: number): HostAction
  readonly slots: number
}

export function createLifecycle(graceMs: number): Lifecycle {
  let alive = false
  let slots = 0
  let releasedAt: number | null = null
  return {
    acquire() {
      slots += 1
      releasedAt = null
      if (alive) return 'attach'
      alive = true
      return 'create'
    },
    release(now) {
      if (slots === 0) return 'none'
      slots -= 1
      if (slots > 0) return 'none'
      releasedAt = now
      return 'detach'
    },
    tick(now) {
      if (!alive || slots > 0 || releasedAt === null || now - releasedAt < graceMs) return 'none'
      alive = false
      releasedAt = null
      return 'destroy'
    },
    get slots() {
      return slots
    },
  }
}
