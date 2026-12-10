/**
 * Whether this visitor sees the world on this side (Tykes World T3.3/T3.4).
 * Browser only. The rules are worldMode.ts; this reads the address, the
 * choice remembered for the visit, and the device, and lets the "Plain view"
 * switch change the answer without a reload.
 */
import { useEffect, useState } from 'react'
import { WORLD_DEFAULTS, WORLD_STORAGE_KEY } from './config.ts'
import { detectWorld } from './detect.ts'
import type { Side } from './types.ts'
import { plainToggleVisible, worldModeFrom } from './worldMode.ts'

/** Kept here too, for when sessionStorage is blocked (some private modes). */
let memoryChoice: string | null = null
const listeners = new Set<() => void>()

// A terminal renderer failure lasts for this page load. Preserve the visitor's
// saved choice so a fresh load can try the world again.
let runtimeFailed = false

export function reportWorldFailure(): void {
  if (runtimeFailed) return
  runtimeFailed = true
  for (const listener of listeners) listener()
}

function readChoice(): { flag: string | null; stored: string | null } {
  const flag = new URLSearchParams(window.location.search).get('world')
  try {
    if (flag === '0' || flag === '1') window.sessionStorage.setItem(WORLD_STORAGE_KEY, flag)
    return { flag, stored: window.sessionStorage.getItem(WORLD_STORAGE_KEY) ?? memoryChoice }
  } catch {
    if (flag === '0' || flag === '1') memoryChoice = flag
    return { flag, stored: memoryChoice }
  }
}

export function worldWanted(side: Side): boolean {
  if (runtimeFailed) return false
  const { flag, stored } = readChoice()
  // Only test the device when the world would otherwise show.
  return worldModeFrom({ hydrated: true, flag, stored, side, canRun: true }) && detectWorld().canRun
}

/**
 * Turns the world off (plain) or back on for the rest of this visit, everywhere
 * at once and without a reload. Drops `?world=` from the address so it cannot
 * overrule the choice.
 */
export function setPlainView(plain: boolean): void {
  const value = plain ? '0' : '1'
  memoryChoice = value
  try {
    window.sessionStorage.setItem(WORLD_STORAGE_KEY, value)
  } catch {
    // Storage blocked: the in-memory choice above still holds for this page.
  }
  const url = new URL(window.location.href)
  if (url.searchParams.has('world')) {
    url.searchParams.delete('world')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }
  for (const listener of listeners) listener()
}

/**
 * Decided on the first render: this app renders only in the browser (no
 * server rendering), so there is nothing to hydrate, and deciding at once
 * means the page never swaps its hero after it has appeared (no layout shift).
 */
export function useWorldMode(side: Side): boolean {
  const [on, setOn] = useState(() => worldWanted(side))
  useEffect(() => {
    const update = () => setOn(worldWanted(side))
    update()
    listeners.add(update)
    return () => {
      listeners.delete(update)
    }
  }, [side])
  return on
}

/** Whether to show the "Plain view" switch on this side. */
export function usePlainToggle(side: Side): boolean {
  const on = useWorldMode(side)
  const defaultOn = WORLD_DEFAULTS[side]
  // Only test the device when the answer could be yes.
  return !runtimeFailed && (on || defaultOn) && plainToggleVisible({ canRun: detectWorld().canRun, defaultOn, modeOn: on })
}
