/**
 * The landing's world (Tykes World T3.3). Loaded only when the world is on.
 * Variant A replaces the hero photo card's photo; variant B fills the hero.
 * Both keep the approved text, buttons and photo (the photo is the poster
 * behind the canvas and the fallback if the world cannot run).
 */
import { useEffect, useRef, useState } from 'react'
import { ChevronsDown } from 'lucide-react'
import { HeroPhoto, HeroText } from '../components/HomeHero'
import { useStageProgress } from './useStageProgress.ts'
import WorldWindow from './WorldWindow.tsx'

/** The front door in the Yard is the Parent login: click it and it opens. */
const DOOR_HOTSPOT = [{ corners: ['doorTopLeft', 'doorBottomRight'], label: 'Parent login', to: '/login', door: true }] as const

/** 0 below `from`, 1 above `to`, smooth between. */
function ease(value: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** True on screens wide enough for the text panel to sit beside the yard. */
function useWide(): boolean {
  const query = '(min-width: 1024px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const update = () => setWide(list.matches)
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [])
  return wide
}

/**
 * Landing variant B (preview with ?world=1&variant=b): the Yard fills the hero
 * and scrolling walks up the path to the front door over four screens. The text
 * sits on a translucent panel in the page's own sky color so it reads at any
 * hour; the yard is framed in the open space beside it (above it on a phone).
 * As the walk goes on the panel fades and the door comes to the middle, ready
 * to click. The headline lives on the yard sign and the door sign, and the
 * buttons give way to the door and the nav (HeroText inScene). Only rendered
 * when the world is on.
 */
export function LandingStage() {
  const stage = useRef<HTMLElement>(null)
  const progress = useStageProgress(stage)
  const wide = useWide()
  const settle = 1 - ease(progress, 0.25, 0.7)
  const framing = wide ? { x: 0.29 * settle, y: 0 } : { x: 0, y: 0 }
  const panel = 1 - ease(progress, 0.04, 0.20)
  // The hint that the yard is a walk (owner's call, 2026-12-09): gone once the walk starts.
  const hint = 1 - ease(progress, 0.004, 0.035)
  const walk = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollBy({ top: Math.round(window.innerHeight * 0.9), behavior: still ? 'auto' : 'smooth' })
  }
  return (
    <section ref={stage} className="relative h-[500vh]">
      <div className="sticky top-0 h-screen overflow-hidden">
        <div className="w-full" style={{ height: wide ? '100%' : `calc(38svh + (100% - 38svh) * ${ease(progress, 0, 0.09)})` }}>
          <WorldWindow side="landing" scene="yard" layout="full" fill progress={progress} framing={framing} hotspots={DOOR_HOTSPOT}>
            <HeroPhoto />
          </WorldWindow>
        </div>
        {hint > 0.02 && (
          <button
            type="button"
            onClick={walk}
            className="absolute z-10 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-navy/90 px-5 py-2.5 text-sm font-semibold text-white shadow-raised backdrop-blur-sm transition-colors hover:bg-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
            style={{
              opacity: hint,
              left: `${50 + framing.x * 50}%`,
              ...(wide ? { bottom: '2rem' } : { top: 'calc(38svh - 3.75rem)' }),
            }}
          >
            Walk up to the door
            <ChevronsDown size={18} aria-hidden="true" className="motion-safe:animate-bounce" />
          </button>
        )}
        {wide && (
          <div className="pointer-events-none absolute inset-0 px-8 pt-20" style={{ opacity: panel }}>
            <div className="mx-auto max-w-7xl">
              <div className={`${panel > 0.05 ? 'pointer-events-auto' : 'invisible'} max-w-sm rounded-3xl bg-canvas/95 p-6 shadow-raised [&_p]:mt-0`}>
                <HeroText inScene />
              </div>
            </div>
          </div>
        )}
      </div>
      {!wide && (
        <div className="absolute inset-x-0 top-[38svh] bg-canvas px-5 py-5 shadow-raised [&_p]:mt-0 [&_p]:text-base">
          <HeroText inScene />
        </div>
      )}
    </section>
  )
}

/** Variant A: the hero card's photo becomes a window onto the Yard. */
export function LandingWindow() {
  return (
    <WorldWindow side="landing" scene="yard" layout="window" fill hotspots={DOOR_HOTSPOT}>
      <HeroPhoto />
    </WorldWindow>
  )
}
