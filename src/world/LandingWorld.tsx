/**
 * The landing's world (Tykes World T3.3). Loaded only when the world is on.
 * Variant A replaces the hero photo card's photo; variant B fills the hero.
 * Both keep the approved text, buttons and photo (the photo is the poster
 * behind the canvas and the fallback if the world cannot run).
 */
import { useEffect, useRef, useState } from 'react'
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
 * to click. Only rendered when the world is on.
 */
export function LandingStage() {
  const stage = useRef<HTMLElement>(null)
  const progress = useStageProgress(stage)
  const wide = useWide()
  const settle = 1 - ease(progress, 0.25, 0.7)
  const framing = wide ? { x: 0.29 * settle, y: 0 } : { x: 0, y: 0 }
  const panel = 1 - ease(progress, 0.04, 0.20)
  return (
    <section ref={stage} className="relative h-[500vh]">
      <div className="sticky top-0 h-screen overflow-hidden">
        <div className="w-full" style={{ height: wide ? '100%' : `calc(38svh + (100% - 38svh) * ${ease(progress, 0, 0.09)})` }}>
          <WorldWindow side="landing" scene="yard" layout="full" fill progress={progress} framing={framing} hotspots={DOOR_HOTSPOT}>
            <HeroPhoto />
          </WorldWindow>
        </div>
        {wide && (
          <div className="pointer-events-none absolute inset-0 px-8 pt-20" style={{ opacity: panel }}>
            <div className="mx-auto max-w-7xl">
              <div className={`${panel > 0.05 ? 'pointer-events-auto' : 'invisible'} max-w-sm rounded-3xl bg-canvas/95 p-6 shadow-raised [&_h1]:text-4xl [&_p]:mt-4 [&_p+div]:mt-5 [&_p+div]:gap-2`}>
                <HeroText />
              </div>
            </div>
          </div>
        )}
      </div>
      {!wide && (
        <div className="absolute inset-x-0 top-[38svh] bg-canvas px-5 py-5 shadow-raised [&_h1]:text-3xl [&_p]:mt-3 [&_p]:text-base [&_p+div]:mt-4 [&_p+div]:gap-2">
          <HeroText />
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
