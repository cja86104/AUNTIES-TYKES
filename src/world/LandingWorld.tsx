/**
 * The landing's world (Tykes World T3.3). Loaded only when the world is on.
 * Variant A replaces the hero photo card's photo; variant B fills the hero.
 * Both keep the approved text, buttons and photo (the photo is the poster
 * behind the canvas and the fallback if the world cannot run).
 */
import { useRef } from 'react'
import { ChevronsDown } from 'lucide-react'
import { HeroPhoto, HeroText } from '../components/HomeHero'
import { useStageProgress } from './useStageProgress.ts'
import { BUILDER_CREDIT } from './lettering.ts'
import { reportWorldFailure } from './useWorldMode.ts'
import WorldWindow from './WorldWindow.tsx'

/**
 * The studio that built the site (credited with the client's permission,
 * 2026-12-09). The UTM tags let Allen Code Co. see visits that came from here.
 */
const BUILDER_URL = 'https://allencodeco.com/?utm_source=auntiestykes.com&utm_medium=referral&utm_campaign=tykes-world'
const BUILDER_LABEL = `${BUILDER_CREDIT.line} ${BUILDER_CREDIT.name} Visit ${BUILDER_CREDIT.site} (opens in a new tab)`

/**
 * The front door in the Yard is the Parent login: click it and it opens. The
 * builder's lawn sign links to the studio that built the site.
 */
const DOOR_HOTSPOT = [
  { corners: ['doorTopLeft', 'doorBottomRight'], label: 'Parent login', to: '/login', door: true },
  { corners: ['builderTopLeft', 'builderBottomRight'], label: BUILDER_LABEL, to: BUILDER_URL, external: true },
] as const

/** 0 below `from`, 1 above `to`, smooth between. */
function ease(value: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * Landing variant B (preview with ?world=1&variant=b): the Yard fills the hero
 * and scrolling walks up the path to the front door over four screens, ending
 * with the door in the middle, ready to click. The words live in the scene
 * (owner's call, 2026-12-09): "Auntie's Tykes" on the yard sign and the
 * welcome paragraph on the sign hanging on the door; HeroText inScene keeps
 * them in the page for screen readers only. A "Walk up to the door" pill at
 * the foot of the screen starts the walk. The linked lawn sign credits the studio.
 */
export function LandingStage() {
  const stage = useRef<HTMLElement>(null)
  const progress = useStageProgress(stage)
  const hint = 1 - ease(progress, 0.004, 0.035)
  const walk = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollBy({ top: Math.round(window.innerHeight * 0.9), behavior: still ? 'auto' : 'smooth' })
  }
  return (
    <section ref={stage} className="relative h-[500vh]">
      {/* The pinned screen must stay the section's first child: useStageProgress measures the walk from it. */}
      <div className="sticky top-0 h-screen overflow-hidden">
        <HeroText inScene />
        <WorldWindow side="landing" scene="yard" layout="full" fill progress={progress} hotspots={DOOR_HOTSPOT} onFailure={reportWorldFailure}>
          <HeroPhoto />
        </WorldWindow>
      </div>
      {hint > 0.02 && (
        // Fixed to the screen, not the stage: the stage starts under the nav, so
        // its own foot is below the fold until the visitor moves.
        <button
          type="button"
          onClick={walk}
          className="fixed bottom-6 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-navy/90 px-5 py-2.5 text-sm font-semibold text-white shadow-raised backdrop-blur-sm transition-colors hover:bg-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
          style={{ opacity: hint, marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          Walk up to the door
          <ChevronsDown size={18} aria-hidden="true" className="motion-safe:animate-bounce" />
        </button>
      )}
    </section>
  )
}

/** Variant A: the hero card's photo becomes a window onto the Yard. */
export function LandingWindow() {
  return (
    <WorldWindow side="landing" scene="yard" layout="window" fill hotspots={DOOR_HOTSPOT} onFailure={reportWorldFailure}>
      <HeroPhoto />
    </WorldWindow>
  )
}
