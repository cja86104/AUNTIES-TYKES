/**
 * The world lab (Tykes World T2.5). DEVELOPMENT ONLY: src/App.tsx mounts it at
 * /__world-lab behind `import.meta.env.DEV`, so it never reaches a production
 * build (scripts/budget.ts fails the build check if it does).
 *
 * Query: scene, layout, date (yyyy-MM-dd), minutes (0-1439), open, tier,
 * meter=1, page, flags (comma list set to 1, e.g. mailboxFlag), card=1 (the
 * landing's hero-card size), calibration=1 (the T2 engine scene instead of
 * the real one; read once per page load), texture=missing (a photo that
 * cannot load, so the porch wall must fall back to its palette color), candidate=1
 * (the entrance modelled in Blender, blueprint Phase 1; read once per page load),
 * light=old (that entrance under the live site's lighting; read once per page load),
 * walk=1 (the landing's real scroll walk and door, on a bare page),
 * weather=clear|cloudy|overcast|drizzle|rain|storm|snow|mixed|fog|none|live (over the
 * candidate only; live asks /api/weather, which only the local dev server answers,
 * see vite.config.ts), wind=0..1 (over that state's own). It exposes the host's debug view on `window.__world` for the
 * e2e tests and shows a frame-time readout with meter=1.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { journeyCamera } from '../candidate/journey.ts'
import { loadEntrance } from '../candidate/load.ts'
import { createLitRenderer } from '../candidate/renderer.ts'
import { withEntrance } from '../candidate/entrance.ts'
import type { EntranceAsset } from '../candidate/asset.ts'
import { WORLD_STORAGE_KEY } from '../config.ts'
import type { FrameStats } from '../frameMeter.ts'
import { restCamera } from '../camera.ts'
import { setDevRenderer } from '../devRenderer.ts'
import { calibrationScene } from '../scenes/calibration.ts'
import { buildYard } from '../scenes/yard.ts'
import type { EasternNow, Layout, OpenState, SceneId, Tier } from '../types.ts'
import { createWeather, type Weather } from '../weather.ts'
import { startWeatherFeed } from '../candidate/weatherFeed.ts'
import { LAB_WEATHER } from '../candidate/weatherLook.ts'
import { configureWorld, getStatus, hostDebug, registerScene, setWorldInputs, subscribe } from '../WorldHost.ts'
import { LandingStage } from '../LandingWorld.tsx'
import WorldWindow from '../WorldWindow.tsx'

/** The window property the e2e tests read. */
export const WORLD_LAB_HOOK = '__world'

// The lab always shows the world (the switch still honours reduced motion and
// a missing WebGL2, which the e2e tests check).
try {
  window.sessionStorage.setItem(WORLD_STORAGE_KEY, '1')
} catch {
  // Storage blocked: ?world=1 in the address works too.
}
// The Blender entrance: fetched before the world starts, so the first frame already has it.
const candidate = new URLSearchParams(window.location.search).get('candidate') === '1'
let entrance: [EntranceAsset, EntranceAsset, EntranceAsset, EntranceAsset | undefined, EntranceAsset | undefined] | null = null
const lit = candidate && new URLSearchParams(window.location.search).get('light') !== 'old'
const labParams = new URLSearchParams(window.location.search)
const weather = createWeather()
const chalkClock = clockFrom(labParams.get('date'), labParams.get('minutes'))
setDevRenderer(lit ? (canvas, tier) => createLitRenderer(canvas, tier, chalkClock?.date, weather) : null)
const entranceLoaded: Promise<void> = candidate
  ? Promise.all([loadEntrance(), loadEntrance('architecture'), loadEntrance('trees'), lit ? loadEntrance('garden') : undefined, lit ? loadEntrance('interior') : undefined]).then((asset) => {
      entrance = asset
    })
  : Promise.resolve()

const calibration = new URLSearchParams(window.location.search).get('calibration') === '1'
registerScene('yard', ({ layout }) => {
  if (calibration) return calibrationScene()
  const yard = entrance === null ? buildYard(1) : withEntrance(buildYard(1), ...entrance)
  if (lit && layout === 'full') {
    const portrait = window.matchMedia('(orientation: portrait)')
    return { ...yard, cameraAt: progress => journeyCamera(progress, portrait.matches) }
  }
  return layout === 'strip' ? { ...yard, camera: restCamera('yard', 'strip') } : yard
})
// The office and cubby scenes arrive in T4 and T5; until then the lab shows the calibration scene for them.
registerScene('office', calibrationScene)
registerScene('cubby', calibrationScene)
Reflect.set(window, WORLD_LAB_HOOK, hostDebug())

const SCENES: readonly SceneId[] = ['yard', 'office', 'cubby']
const LAYOUTS: readonly Layout[] = ['full', 'window', 'strip']
const OPEN: readonly OpenState[] = ['open', 'closed', 'early_close', 'before_hours', 'after_hours']
const TIERS: readonly Tier[] = ['low', 'mid', 'high']

const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  allowed.find((candidate) => candidate === value) ?? fallback

function clockFrom(date: string | null, minutes: string | null): EasternNow | null {
  if (date === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const at = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(at.getTime())) return null
  const m = Number(minutes ?? '720')
  return {
    date,
    minutes: Number.isFinite(m) ? Math.max(0, Math.min(1439, Math.floor(m))) : 720,
    weekday: at.getUTCDay() as EasternNow['weekday'],
  }
}

function weatherFrom(name: string | null, wind: string | null): Weather | null {
  const state = Object.entries(LAB_WEATHER).find(([key]) => key === name)?.[1]
  if (state === undefined) return null
  const blow = wind === null || wind.trim() === '' ? NaN : Number(wind)
  return Number.isFinite(blow) ? { ...state, wind: Math.max(0, Math.min(1, blow)) } : state
}

/** Holds the lab until the Blender entrance is in, and says plainly why if it cannot be. */
function CandidateGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!candidate)
  const [failure, setFailure] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    entranceLoaded.then(
      () => {
        if (!cancelled) setReady(true)
      },
      (error: unknown) => {
        if (!cancelled) setFailure(error instanceof Error ? error.message : String(error))
      },
    )
    return () => {
      cancelled = true
    }
  }, [])
  if (failure !== null) {
    return (
      <p role="alert" data-testid="candidate-failure" className="bg-white p-6 font-mono text-sm text-ink">
        The Blender entrance did not load, so nothing is drawn. {failure}
      </p>
    )
  }
  return ready ? <>{children}</> : null
}

export default function WorldLab() {
  return (
    <CandidateGate>
      <Lab />
    </CandidateGate>
  )
}

function Lab() {
  const [params] = useSearchParams()
  const scene = pick(params.get('scene'), SCENES, 'yard')
  const layout = pick(params.get('layout'), LAYOUTS, 'window')
  const page = params.get('page') === '2' ? '2' : '1'
  const showMeter = params.get('meter') === '1'
  const [stats, setStats] = useState<{ gap: FrameStats; work: FrameStats } | null>(null)

  const date = params.get('date')
  const minutes = params.get('minutes')
  const open = params.get('open')
  const tier = params.get('tier')
  const flagList = params.get('flags') ?? ''
  const card = params.get('card') === '1'
  const missingPhoto = params.get('texture') === 'missing'
  useEffect(() => {
    // An unreadable image (not a 404, which the browser would log as an error).
    configureWorld({ photoUrl: missingPhoto ? 'data:image/png;base64,AAAA' : '/hero-rainbow-wall.jpg' })
  }, [missingPhoto])
  useEffect(() => {
    const flags: Record<string, number> = {}
    for (const name of flagList.split(',')) if (name.trim() !== '') flags[name.trim()] = 1
    setWorldInputs({ flags })
  }, [flagList])

  const weatherName = params.get('weather')
  const wind = params.get('wind')
  useEffect(() => {
    weather.hold(weatherFrom(weatherName, wind))
    if (weatherName !== 'live') return
    // As the real page must: nothing is asked until the first frame is drawn.
    let stop: (() => void) | null = null
    const begin = () => {
      if (stop !== null || getStatus() !== 'ready') return
      stop = startWeatherFeed(weather, {
        ask: (url, init) => fetch(url, init),
        doc: document,
        wall: () => Date.now(),
        every: (fn, ms) => {
          const id = setInterval(fn, ms)
          return () => clearInterval(id)
        },
      })
    }
    const unsubscribe = subscribe(begin)
    begin()
    return () => {
      unsubscribe()
      stop?.()
    }
  }, [weatherName, wind])

  useEffect(() => {
    configureWorld({
      clock: clockFrom(date, minutes),
      open: open === null ? null : pick(open, OPEN, 'open'),
      tier: tier === null ? null : pick(tier, TIERS, 'mid'),
    })
  }, [date, minutes, open, tier])

  useEffect(() => {
    if (!showMeter) return
    const debug = hostDebug()
    const id = setInterval(() => setStats({ gap: debug.meter(), work: debug.work() }), 500)
    return () => clearInterval(id)
  }, [showMeter])

  // The landing's own stage: its scroll, its hint and its door link.
  if (params.get('walk') === '1') {
    return (
      <main>
        <LandingStage />
        <div className="h-screen bg-canvas" />
      </main>
    )
  }

  const other = new URLSearchParams(params)
  other.set('page', page === '1' ? '2' : '1')

  return (
    <main className="min-h-screen bg-canvas p-4 text-ink">
      <p className="mb-3 font-display text-lg font-bold">
        World lab · {scene} · {layout} · page {page}{' '}
        <Link to={`/__world-lab?${other.toString()}`} className="ml-3 text-sm underline">
          Next lab page
        </Link>
      </p>
      {showMeter && stats !== null && (
        <p className="mb-3 font-mono text-sm" data-testid="world-meter">
          frames {stats.gap.frames} · median {stats.gap.medianMs.toFixed(1)} ms · p95 {stats.gap.p95Ms.toFixed(1)} ms · draw
          work median {stats.work.medianMs.toFixed(2)} ms · p95 {stats.work.p95Ms.toFixed(2)} ms
        </p>
      )}
      <div
        className={
          card
            ? 'h-[420px] w-full max-w-[600px] overflow-hidden rounded-[2rem] sm:h-[520px]'
            : layout === 'full'
              ? 'h-[70vh] overflow-hidden rounded-3xl'
              : 'overflow-hidden rounded-3xl'
        }
      >
        <WorldWindow side="landing" scene={scene} layout={card ? 'full' : layout}>
          <div data-testid="world-fallback" className="flex h-full min-h-24 items-center justify-center bg-white text-sm">
            Plain view
          </div>
        </WorldWindow>
      </div>
      {/* Room to scroll the world off screen (the pause test). */}
      <div className="h-[200vh]" />
    </main>
  )
}
