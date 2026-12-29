import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { HostStatus } from './WorldHost.ts'
import type { Layout, SceneId, Side } from './types.ts'
import { useWorldMode } from './useWorldMode.ts'

/**
 * A real link laid over a part of the scene, e.g. the front door â†’ Parent
 * login. It covers the box between two corner anchors and shows nothing but a
 * focus ring; the scene itself is what you click. A door hotspot swings the
 * front door open before going.
 */
export interface WorldHotspot {
  corners: readonly [string, string]
  label: string
  /** An app route, or with `external` a full URL that opens in a new tab. */
  to: string
  door?: boolean
  external?: boolean
}

/** Framing beside a text panel: see WorldHost.setFraming. */
export interface WorldFraming {
  x: number
  y: number
}

export interface WorldWindowProps {
  side: Side
  scene: SceneId
  layout: Layout
  /** Fill the parent's box instead of the layout's own height (the hero card sets its own). */
  fill?: boolean
  /** Landing variant B: how far along the walk to the door, 0 to 1. */
  progress?: number
  hotspots?: readonly WorldHotspot[]
  onFailure?: () => void
  framing?: WorldFraming
  /** What shows when the world is off, failed, or still loading: today's UI. */
  children?: ReactNode
}

/** Fixed heights, so the box never changes size when the world fades in. */
const LAYOUT_CLASS: Readonly<Record<Layout, string>> = {
  full: 'h-full w-full',
  window: 'h-[260px] w-full sm:h-[360px]',
  strip: 'h-24 w-full',
}

type HostModule = typeof import('./WorldHost.ts')

/**
 * A window onto Tykes World (T2.4, T3.3). With the world off it renders its
 * children and nothing else: no wrapper, no reserved space, the page exactly
 * as today. With it on it renders a fixed-size box holding the children, and
 * the shared world canvas fades in over them once its first frame is drawn.
 */
export default function WorldWindow({ side, scene, layout, fill = false, progress, hotspots, framing, onFailure, children }: WorldWindowProps) {
  const navigate = useNavigate()
  const on = useWorldMode(side)
  const [status, setStatus] = useState<HostStatus>('idle')
  const slot = useRef<HTMLDivElement>(null)
  const host = useRef<HostModule | null>(null)
  const pins = useRef<(HTMLAnchorElement | null)[]>([])
  const [meter, setMeter] = useState<string | null>(null)

  // Where the walk stands now, for the first frame: the world loads later than this renders.
  const walk = useRef(progress)
  useEffect(() => {
    walk.current = progress
  }, [progress])

  useEffect(() => {
    if (!on) return
    let cancelled = false
    let release: (() => void) | null = null
    let unsubscribe: (() => void) | null = null
    import('./WorldHost.ts')
      .then((module) => {
        const element = slot.current
        if (cancelled || element === null) return
        host.current = module
        unsubscribe = module.subscribe(() => setStatus(module.getStatus()))
        // Before the first frame, or it is drawn from the hero card's view and then jumps to the walk.
        module.setProgress(walk.current ?? null)
        release = module.acquire(element, { side, scene, layout })
        setStatus(module.getStatus())
      })
      .catch(() => {
        if (!cancelled) setStatus('failed')
      })
    return () => {
      cancelled = true
      release?.()
      unsubscribe?.()
      host.current?.setProgress(null)
      host.current?.setFraming(0, 0)
      void host.current?.swingDoor(0, 1)
    }
  }, [on, side, scene, layout])

  useEffect(() => {
    if (on && status === 'failed') onFailure?.()
  }, [on, status, onFailure])

  const frameX = framing?.x ?? 0
  const frameY = framing?.y ?? 0
  useEffect(() => {
    if (on && status === 'ready') host.current?.setFraming(frameX, frameY)
  }, [on, status, frameX, frameY])

  useEffect(() => {
    if (on && status === 'ready') host.current?.setProgress(progress ?? null)
  }, [on, status, progress])

  // Keep each hotspot over its part of the scene as the camera moves.
  useEffect(() => {
    if (!on || status !== 'ready' || hotspots === undefined || hotspots.length === 0) return
    let frame = 0
    const place = () => {
      hotspots.forEach((hotspot, i) => {
        const pin = pins.current[i]
        if (pin === null || pin === undefined) return
        const a = host.current?.anchorOnScreen(hotspot.corners[0]) ?? null
        const b = host.current?.anchorOnScreen(hotspot.corners[1]) ?? null
        const left = a === null || b === null ? 0 : Math.min(a[0], b[0])
        const right = a === null || b === null ? 0 : Math.max(a[0], b[0])
        const top = a === null || b === null ? 0 : Math.min(a[1], b[1])
        const bottom = a === null || b === null ? 0 : Math.max(a[1], b[1])
        if (a === null || b === null || right <= 0 || left >= 1 || bottom <= 0 || top >= 1) {
          pin.style.visibility = 'hidden'
          return
        }
        pin.style.visibility = 'visible'
        pin.style.left = `${(left * 100).toFixed(2)}%`
        pin.style.top = `${(top * 100).toFixed(2)}%`
        pin.style.width = `${((right - left) * 100).toFixed(2)}%`
        pin.style.height = `${((bottom - top) * 100).toFixed(2)}%`
      })
      frame = requestAnimationFrame(place)
    }
    frame = requestAnimationFrame(place)
    return () => cancelAnimationFrame(frame)
  }, [on, status, hotspots])

  // ?meter=1: frame times on the page itself, for measuring on a phone.
  useEffect(() => {
    if (!on || status !== 'ready' || new URLSearchParams(window.location.search).get('meter') !== '1') return
    const id = setInterval(() => {
      const stats = host.current?.frameStats()
      if (stats === undefined) return
      setMeter(
        `${stats.gap.frames} frames Â· median ${stats.gap.medianMs.toFixed(1)} ms Â· p95 ${stats.gap.p95Ms.toFixed(1)} ms Â· draw ${stats.work.medianMs.toFixed(2)} ms`,
      )
    }, 500)
    return () => clearInterval(id)
  }, [on, status])

  const going = useRef(false)
  const ajar = (hotspot: WorldHotspot, to: number) => {
    if (hotspot.door === true && !going.current) void host.current?.swingDoor(to, 300)
  }
  const go = (hotspot: WorldHotspot, event: MouseEvent<HTMLAnchorElement>) => {
    // Modified clicks (new tab, new window) stay ordinary links.
    if (hotspot.door !== true || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (going.current) return
    going.current = true
    const swing = host.current?.swingDoor(1, 650) ?? Promise.resolve()
    void swing.then(() => {
      going.current = false
      navigate(hotspot.to)
    })
  }

  if (!on) return <>{children}</>

  return (
    <div
      className={`relative overflow-hidden ${fill ? 'h-full w-full' : LAYOUT_CLASS[layout]}`}
      data-world={scene}
      data-world-status={status}
    >
      <div className="absolute inset-0">{children}</div>
      {status !== 'failed' && <div ref={slot} className="absolute inset-0" aria-hidden="true" />}
      {meter !== null && (
        <p className="absolute bottom-2 left-2 rounded-md bg-ink/80 px-2 py-1 font-mono text-[11px] text-white" data-testid="world-meter">
          {meter}
        </p>
      )}
      {status === 'ready' &&
        hotspots?.map((hotspot, i) =>
          hotspot.external === true ? (
            <a
              key={hotspot.to}
              href={hotspot.to}
              target="_blank"
              rel="noopener"
              aria-label={hotspot.label}
              title={hotspot.label}
              ref={(element) => {
                pins.current[i] = element
              }}
              style={{ visibility: 'hidden' }}
              className="absolute cursor-pointer rounded-md focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
            />
          ) : (
            <Link
              key={hotspot.to}
              to={hotspot.to}
              aria-label={hotspot.label}
              title={hotspot.label}
              ref={(element) => {
                pins.current[i] = element
              }}
              style={{ visibility: 'hidden' }}
              onClick={(event) => go(hotspot, event)}
              onPointerEnter={() => ajar(hotspot, 0.12)}
              onPointerLeave={() => ajar(hotspot, 0)}
              onFocus={() => ajar(hotspot, 0.12)}
              onBlur={() => ajar(hotspot, 0)}
              className="absolute cursor-pointer rounded-md focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
            />
          ),
        )}
    </div>
  )
}
