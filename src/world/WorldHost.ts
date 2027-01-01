/**
 * The world host (Tykes World T2.4). Browser only, lazily loaded (its chunk is
 * `WorldHost`). One WebGL context for the whole visit, in module scope like
 * src/lib/roPlayback.ts: App.tsx remounts a layout's subtree on every
 * navigation, so each `WorldWindow` lends the host a slot and the one canvas
 * moves between slots; a navigation never recreates the context.
 *
 * It draws only while its slot is on screen and the page is visible, caps
 * window and strip layouts at 30 fps, caps the pixel ratio per tier, eases
 * particles down when frames run late (never the scene), and, if the GPU takes
 * the context away and does not give it back, starts once more on a fresh
 * canvas and after that fails so every window shows its plain fallback.
 */
import { restCamera, withParallax } from './camera.ts'
import { MAX_DPR } from './capabilities.ts'
import { easternNow } from './clock.ts'
import { LIVE_WEATHER } from './config.ts'
import { createContextRecovery } from './contextRecovery.ts'
import { detectWorld } from './detect.ts'
import { createFrameMeter, type FrameStats } from './frameMeter.ts'
import { createGovernor } from './governor.ts'
import { createLifecycle } from './hostLifecycle.ts'
import { openStateAt, type HoursEvent } from './hours.ts'
import { loadYard } from './loadYard.ts'
import { transformPoint, viewProjectionFor, type Camera } from './matrix.ts'
import { PARTICLE_KINDS, particleCounts, particleLayout } from './particles.ts'
import { createWorldRenderer, type WorldRenderer } from './renderer.ts'
import { letteringTexture, loadTexture } from './texture.ts'
import { letteringFaces, type SceneBuilder, type SceneSpec } from './sceneSpec.ts'
import { seasonOn } from './season.ts'
import { skyAt } from './sky.ts'
import type { EasternNow, Layout, OpenState, SceneId, Side, Tier } from './types.ts'
import { createWeather, type Weather } from './weather.ts'
import { startWeatherFeed } from './weatherFeed.ts'

export type HostStatus = 'idle' | 'loading' | 'ready' | 'failed'

/** How long to wait for the browser to give a lost context back. */
export const RESTORE_WAIT_MS = 1500
/** How long the context outlives its last window (covers a navigation). */
export const GRACE_MS = 3000

export interface WindowOptions {
  side: Side
  scene: SceneId
  layout: Layout
}

/* ------------------------------ scene registry ---------------------------- */

const builders = new Map<SceneId, SceneBuilder>([
  ['yard', async ({ layout }) => {
    const yard = await loadYard()
    return layout === 'strip' ? { ...yard, camera: restCamera('yard', 'strip') } : yard
  }],
])

/** Lab only, until another side has a scene of its own. */
export function registerScene(id: SceneId, build: SceneBuilder): void {
  if (import.meta.env.DEV) builders.set(id, build)
}

/* --------------------------------- inputs --------------------------------- */

let events: readonly HoursEvent[] = []
let flags: Readonly<Record<string, number>> = {}
let clockOverride: EasternNow | null = null
let tierOverride: Tier | null = null
let progress: number | null = null
let photoUrl = '/hero-rainbow-wall.jpg'
/** What the sky over the yard is really doing: read live, or (the lab) held at one state or none. */
const weather = createWeather()
let liveWeather = LIVE_WEATHER
let stopWeather: (() => void) | null = null

/** Starts asking once the first frame is drawn, never before; stops when the last window goes. */
function followWeather(): void {
  const wanted = liveWeather && active !== null
  if (!wanted) {
    stopWeather?.()
    stopWeather = null
  } else if (stopWeather === null && status === 'ready') {
    stopWeather = startWeatherFeed(weather, {
      ask: (url, init) => fetch(url, init),
      doc: document,
      wall: () => Date.now(),
      every: (fn, ms) => {
        const id = setInterval(fn, ms)
        return () => clearInterval(id)
      },
    })
  }
}
let photoState: 'loading' | 'shown' | 'missing' = 'loading'

/** The landing's variant B: where along the walk to the door the visitor has scrolled (0 to 1), or null. */
export function setProgress(next: number | null): void {
  progress = next === null || !Number.isFinite(next) ? null : Math.max(0, Math.min(1, next))
}

let framing = { x: 0, y: 0 }

/**
 * Slides the picture across the screen without turning the camera, in screen
 * halves (0.3 = 15 % of the width): frames the scene beside a text panel.
 */
export function setFraming(x: number, y: number): void {
  framing = { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 }
}

const door = { value: 0, from: 0, to: 0, start: 0, ms: 1, done: null as (() => void) | null }

/**
 * Swings the front door to `to` (0 shut … 1 open) over `ms`; resolves when it
 * gets there, or at once with no world drawing.
 */
export function swingDoor(to: number, ms: number): Promise<void> {
  door.done?.()
  door.done = null
  const target = Math.max(0, Math.min(1, to))
  if (runtime === null || raf === 0) {
    door.value = target
    door.to = target
    return Promise.resolve()
  }
  door.from = door.value
  door.to = target
  door.start = performance.now()
  door.ms = Math.max(1, ms)
  return new Promise((resolve) => {
    door.done = resolve
  })
}
let openOverride: OpenState | null = null

/**
 * What the app tells the world: calendar events (closures) and object flags.
 */
export function setWorldInputs(next: {
  events?: readonly HoursEvent[]
  flags?: Readonly<Record<string, number>>
}): void {
  if (next.events !== undefined) events = next.events
  if (next.flags !== undefined) flags = next.flags
  updateState(performance.now(), true)
}

/** Lab only: a fixed moment, a fixed sign state, a fixed tier, another photo, and the weather: a state, none (null) or live. */
export function configureWorld(next: {
  clock?: EasternNow | null
  open?: OpenState | null
  tier?: Tier | null
  photoUrl?: string
  weather?: Weather | null | 'live'
}): void {
  // Production builds drop the rest.
  if (!import.meta.env.DEV) return
  if (next.weather !== undefined) {
    liveWeather = next.weather === 'live'
    weather.hold(next.weather === 'live' ? null : next.weather)
    followWeather()
  }
  if (next.photoUrl !== undefined && next.photoUrl !== photoUrl) {
    photoUrl = next.photoUrl
    if (runtime !== null) void loadPhoto(runtime.renderer)
  }
  if (next.clock !== undefined) clockOverride = next.clock
  if (next.open !== undefined) openOverride = next.open
  if (next.tier !== undefined) tierOverride = next.tier
  updateState(performance.now(), true)
}

/* --------------------------------- status --------------------------------- */

let status: HostStatus = 'idle'
const listeners = new Set<() => void>()

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getStatus(): HostStatus {
  return status
}

function setStatus(next: HostStatus): void {
  if (next === status) return
  status = next
  for (const listener of listeners) listener()
  followWeather()
}

/* --------------------------------- runtime -------------------------------- */

interface Runtime {
  canvas: HTMLCanvasElement
  renderer: WorldRenderer
  tier: Tier
}

interface Slot {
  element: HTMLElement
  options: WindowOptions
}

const life = createLifecycle(GRACE_MS)
const meter = createFrameMeter()
/** Time spent drawing each frame (CPU side), so headroom shows even when the screen's refresh sets the gap. */
const workMeter = createFrameMeter()
let governor = createGovernor({ budgetMs: 16.7, windowFrames: 60 })
let recovery = createContextRecovery({ waitMs: RESTORE_WAIT_MS, maxRecreates: 1 })

let runtime: Runtime | null = null
let contexts = 0
let frames = 0
let acquiredAt = 0
let readyMs = -1
const slots: Slot[] = []
let active: Slot | null = null
let spec: SceneSpec | null = null
let specKey = ''
let bulbKey = ''
let raf = 0
let lastDraw = 0
let lastState = -Infinity
let onScreen = true
let glow = -1
let particleKey = ''
let camera: Camera | null = null
const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
let ticker: ReturnType<typeof setInterval> | null = null
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let loseExtension: WEBGL_lose_context | null = null

const now = () => performance.now()

const surroundings = { today: () => (clockOverride ?? easternNow(new Date())).date, weather, scale: () => governor.scale }

function makeRuntime(): Runtime | null {
  const tier = tierOverride ?? detectWorld().tier
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity 400ms ease'
  canvas.addEventListener('webglcontextlost', onContextLost)
  canvas.addEventListener('webglcontextrestored', onContextRestored)
  try {
    const renderer = createWorldRenderer(canvas, tier, surroundings)
    loseExtension = renderer.gl.getExtension('WEBGL_lose_context')
    contexts += 1
    return { canvas, renderer, tier }
  } catch {
    return null
  }
}

function dropRuntime(): void {
  if (runtime === null) return
  cancelAnimationFrame(raf)
  raf = 0
  const { canvas, renderer } = runtime
  canvas.removeEventListener('webglcontextlost', onContextLost)
  canvas.removeEventListener('webglcontextrestored', onContextRestored)
  if (!renderer.gl.isContextLost()) {
    renderer.destroy()
    renderer.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  canvas.remove()
  runtime = null
  contexts = Math.max(0, contexts - 1)
  specKey = ''
  particleKey = ''
  bulbKey = ''
}

function fail(): void {
  dropRuntime()
  stopTicker()
  setStatus('failed')
}

/* -------------------------------- pictures -------------------------------- */

/**
 * The porch photo, for one renderer (one context).
 * One that arrives after its context was replaced is dropped.
 */
async function loadPhoto(renderer: WorldRenderer): Promise<void> {
  const gl = renderer.gl
  const current = () => runtime?.renderer === renderer && !gl.isContextLost()
  photoState = 'loading'
  const photo = await loadTexture(gl, photoUrl)
  if (!current()) return
  renderer.setPhoto(photo?.texture ?? null, photo === null ? 1 : photo.width / photo.height)
  photoState = photo === null ? 'missing' : 'shown'
}

/**
 * The signs' words, for one renderer (one context).
 * Lettering that arrives after its context was replaced is dropped.
 */
async function loadLettering(renderer: WorldRenderer, faces: NonNullable<SceneSpec['lettering']>): Promise<void> {
  const gl = renderer.gl
  const letters = await letteringTexture(gl, letteringFaces(faces).map((face) => face.width / face.height))
  if (runtime?.renderer === renderer && !gl.isContextLost()) renderer.setLetters(letters)
  else if (letters !== null && !gl.isContextLost()) gl.deleteTexture(letters.texture)
}

/* ------------------------------ slots / layout ---------------------------- */

function activate(slot: Slot): void {
  if (runtime === null) return
  active = slot
  slot.element.appendChild(runtime.canvas)
  const key = `${slot.options.scene}|${slot.options.side}|${slot.options.layout}`
  if (key !== specKey) {
    const build = builders.get(slot.options.scene)
    if (build === undefined) {
      fail()
      return
    }
    const built = build({ side: slot.options.side, layout: slot.options.layout })
    if (built instanceof Promise) {
      const { renderer } = runtime
      // Nothing is drawn meanwhile, so the window goes on showing what is behind the canvas.
      stopLoop()
      spec = null
      built.then(
        (ready) => {
          if (active === slot && runtime?.renderer === renderer && specKey !== key) show(slot, key, ready)
        },
        () => {
          if (active === slot && runtime?.renderer === renderer) fail()
        },
      )
      return
    }
    show(slot, key, built)
    return
  }
  present(slot)
}

/** Gives the renderer a scene and starts drawing it in this window. */
function show(slot: Slot, key: string, next: SceneSpec): void {
  if (runtime === null) return
  spec = next
  specKey = key
  runtime.renderer.setScene(spec.buffer, spec.porchLight)
  runtime.renderer.setFog(spec.fog[0], spec.fog[1])
  runtime.renderer.setDoorHinge(spec.door?.hinge ?? [0, 0, 0])
  if (spec.decals !== undefined) {
    runtime.renderer.setDecals(spec.decals)
    void loadPhoto(runtime.renderer)
  }
  runtime.renderer.setLettering(spec.lettering ?? null)
  runtime.renderer.setLetters(null)
  if (spec.lettering !== undefined) void loadLettering(runtime.renderer, spec.lettering)
  particleKey = ''
  bulbKey = ''
  present(slot)
}

function present(slot: Slot): void {
  observe(slot.element)
  sizeToSlot()
  updateState(now(), true)
  startLoop()
}

function observe(element: HTMLElement): void {
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  resizeObserver = new ResizeObserver(() => sizeToSlot())
  resizeObserver.observe(element)
  intersectionObserver = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting)
    if (onScreen) startLoop()
    else stopLoop()
  })
  intersectionObserver.observe(element)
  element.onpointermove = (event: PointerEvent) => {
    const box = element.getBoundingClientRect()
    pointer.tx = ((event.clientX - box.left) / Math.max(1, box.width)) * 2 - 1
    pointer.ty = -(((event.clientY - box.top) / Math.max(1, box.height)) * 2 - 1)
  }
  element.onpointerleave = () => {
    pointer.tx = 0
    pointer.ty = 0
  }
}

function sizeToSlot(): void {
  if (runtime === null || active === null) return
  const box = active.element.getBoundingClientRect()
  runtime.renderer.resize(box.width, box.height, Math.min(window.devicePixelRatio || 1, MAX_DPR[runtime.tier]))
}

/* ---------------------------------- state --------------------------------- */

function updateState(at: number, immediate: boolean): void {
  if (runtime === null || spec === null) return
  const moment = clockOverride ?? easternNow(new Date())
  const season = seasonOn(moment.date)
  const open = openOverride ?? openStateAt(moment, events)
  const sky = skyAt(moment, season, open)
  // A closure changes the windows at once in skyAt; ease it here (T1.4 ruling).
  const step = immediate || clockOverride !== null ? 1 : Math.min(1, (at - lastState) / 30_000)
  glow = glow < 0 ? sky.windowGlow : glow + (sky.windowGlow - glow) * Math.max(0, step)
  lastState = at
  runtime.renderer.setState({ sky: { ...sky, windowGlow: glow }, season, open, flags: { ...flags, door: door.value } })

  // The string lights, in their season (the scene's own bulbs).
  const lightsKey = `${season.lights > 0 && spec.lights !== undefined ? 1 : 0}|${specKey}`
  if (lightsKey !== bulbKey) {
    bulbKey = lightsKey
    runtime.renderer.setBulbs(season.lights > 0 && spec.lights !== undefined ? spec.lights : null)
  }

  const counts = particleCounts(season, sky, runtime.tier)
  const scale = governor.scale
  const key = PARTICLE_KINDS.map((kind) => Math.floor(counts[kind] * scale)).join(',') + `|${specKey}`
  if (key !== particleKey) {
    particleKey = key
    const yard = spec.particleBounds
    const tree = spec.leafBounds ?? yard
    runtime.renderer.setParticles(
      PARTICLE_KINDS.map((kind, i) => {
        const bounds = kind === 'leaf' || kind === 'petal' ? tree : yard
        return { kind, data: particleLayout(kind, Math.floor(counts[kind] * scale), i + 1, bounds), bounds }
      }),
    )
  }
}

/* ---------------------------------- loop ---------------------------------- */

function startLoop(): void {
  if (raf !== 0 || runtime === null || !onScreen || document.hidden) return
  lastDraw = 0
  raf = requestAnimationFrame(frame)
}

function stopLoop(): void {
  cancelAnimationFrame(raf)
  raf = 0
}

function frame(at: number): void {
  raf = 0
  if (runtime === null || spec === null || active === null) return
  raf = requestAnimationFrame(frame)
  const capped = active.options.layout !== 'full'
  if (lastDraw !== 0 && capped && at - lastDraw < 1000 / 30 - 2) return
  const delta = lastDraw === 0 ? 0 : at - lastDraw
  lastDraw = at
  if (delta > 0 && delta < 250) {
    meter.add(delta)
    governor.report(delta)
  }
  if (door.value !== door.to || door.done !== null) {
    const t = Math.min(1, (performance.now() - door.start) / door.ms)
    const eased = t * t * (3 - 2 * t)
    door.value = door.from + (door.to - door.from) * eased
    updateState(at, false)
    if (t >= 1) {
      door.value = door.to
      door.done?.()
      door.done = null
    }
  } else if (at - lastState > 1000) updateState(at, false)

  pointer.x += (pointer.tx - pointer.x) * 0.06
  pointer.y += (pointer.ty - pointer.y) * 0.06
  const base = progress !== null && spec.cameraAt !== undefined ? spec.cameraAt(progress) : spec.camera
  camera = { ...withParallax(base, pointer.x, pointer.y, spec.parallax), shiftX: framing.x, shiftY: framing.y }
  const started = performance.now()
  runtime.renderer.render(camera, at)
  workMeter.add(Math.max(0.001, performance.now() - started))
  frames += 1
  if (status !== 'ready') {
    runtime.canvas.style.opacity = '1'
    if (readyMs < 0) readyMs = performance.now() - acquiredAt
    setStatus('ready')
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLoop()
  else startLoop()
})

/* -------------------------------- recovery -------------------------------- */

function onContextLost(event: Event): void {
  event.preventDefault()
  stopLoop()
  if (runtime !== null) runtime.canvas.style.opacity = '0'
  if (recovery.lost(now()) === 'fail') fail()
  else setStatus('loading')
}

function onContextRestored(): void {
  if (runtime === null || recovery.restored() !== 'resume') return
  try {
    runtime.renderer = createWorldRenderer(runtime.canvas, runtime.tier, surroundings)
  } catch {
    fail()
    return
  }
  specKey = ''
  if (active !== null) activate(active)
}

function recreate(): void {
  if (runtime === null) return
  const old = runtime
  old.canvas.removeEventListener('webglcontextlost', onContextLost)
  old.canvas.removeEventListener('webglcontextrestored', onContextRestored)
  old.canvas.remove()
  contexts = Math.max(0, contexts - 1)
  runtime = makeRuntime()
  specKey = ''
  particleKey = ''
  bulbKey = ''
  if (runtime === null) {
    fail()
    return
  }
  if (active !== null) activate(active)
}

/* --------------------------------- ticker --------------------------------- */

function startTicker(): void {
  if (ticker !== null) return
  ticker = setInterval(() => {
    const at = now()
    if (life.tick(at) === 'destroy') {
      dropRuntime()
      stopTicker()
      setStatus('idle')
      return
    }
    const action = recovery.tick(at)
    if (action === 'recreate') recreate()
    else if (action === 'fail') fail()
  }, 250)
}

function stopTicker(): void {
  if (ticker !== null) clearInterval(ticker)
  ticker = null
}

/* ------------------------------- public API ------------------------------- */

/**
 * Lends the world a slot. Returns the function that takes it back; call it
 * on unmount. With several slots at once the newest shows the world.
 */
export function acquire(element: HTMLElement, options: WindowOptions): () => void {
  const slot: Slot = { element, options }
  if (status === 'failed') return () => undefined
  const action = life.acquire(now())
  if (acquiredAt === 0) acquiredAt = now()
  slots.push(slot)
  if (action === 'create' || runtime === null) {
    governor = createGovernor({ budgetMs: 16.7, windowFrames: 60 })
    recovery = createContextRecovery({ waitMs: RESTORE_WAIT_MS, maxRecreates: 1 })
    runtime = makeRuntime()
    if (runtime === null) {
      fail()
      return () => undefined
    }
    setStatus('loading')
  }
  startTicker()
  activate(slot)

  let released = false
  return () => {
    if (released) return
    released = true
    life.release(now())
    const index = slots.indexOf(slot)
    if (index >= 0) slots.splice(index, 1)
    element.onpointermove = null
    element.onpointerleave = null
    if (active !== slot) return
    active = null
    const next = slots[slots.length - 1]
    if (next !== undefined) activate(next)
    else {
      followWeather()
      stopLoop()
      resizeObserver?.disconnect()
      intersectionObserver?.disconnect()
      runtime?.canvas.remove()
    }
  }
}

/**
 * Where a scene point is on screen, 0..1 from the top-left of the window, or
 * null when it is behind the camera or nothing is drawing. Hotspots use it.
 */
export function anchorOnScreen(name: string): [number, number] | null {
  return anchor(name)
}

function anchor(name: string): [number, number] | null {
  const point = spec?.anchors[name]
  if (point === undefined || camera === null || runtime === null) return null
  const { width, height } = runtime.canvas
  const clip = transformPoint(viewProjectionFor(camera, width / Math.max(1, height)), point)
  if (clip[3] <= 0) return null
  return [(clip[0] / clip[3] + 1) / 2, 1 - (clip[1] / clip[3] + 1) / 2]
}

/** The lab's view of the host (e2e and ?meter=1). Not attached to window outside the dev-only lab. */
export interface HostDebug {
  readonly ready: boolean
  readonly contexts: number
  readonly frames: number
  readonly status: HostStatus
  /** Milliseconds from the first window asking for the world to its first frame; -1 until then. */
  readonly readyMs: number
  /** The porch photo: still loading, shown, or missing (the wall color shows). */
  readonly photo: 'loading' | 'shown' | 'missing'
  probe(nx: number, ny: number): [number, number, number, number]
  /** RGBA bytes (0-255) of a box of canvas pixels centred on (nx, ny). */
  pixels(nx: number, ny: number, width: number, height: number): number[]
  anchor(name: string): [number, number] | null
  glError(): number
  loseContext(): void
  restoreContext(): void
  meter(): FrameStats
  /** How long each frame took to draw (CPU side), as opposed to the gap between frames. */
  work(): FrameStats
}

/**
 * Frame times for the `?meter=1` readout (the iPhone numbers at the owner
 * gates): the gap between frames, and each frame's own drawing work.
 */
export function frameStats(): { gap: FrameStats; work: FrameStats } {
  return { gap: meter.stats(), work: workMeter.stats() }
}

/**
 * The dev lab's hook for the e2e tests. Development only: production builds
 * replace import.meta.env.DEV with false and drop all of it.
 */
export const hostDebug: () => HostDebug = import.meta.env.DEV ? (): HostDebug => ({
    get ready() {
      return status === 'ready'
    },
    get contexts() {
      return contexts
    },
    get frames() {
      return frames
    },
    get status() {
      return status
    },
    get readyMs() {
      return readyMs
    },
    get photo() {
      return photoState
    },
    probe(nx, ny) {
      const value = runtime?.renderer.probe(nx, ny) ?? [0, 0, 0, 0]
      return [value[0], value[1], value[2], value[3]]
    },
    pixels(nx, ny, width, height) {
      return Array.from(runtime?.renderer.readBox(nx, ny, width, height) ?? [])
    },
    anchor,
    glError() {
      return runtime === null ? -1 : runtime.renderer.gl.getError()
    },
    loseContext() {
      loseExtension = runtime?.renderer.gl.getExtension('WEBGL_lose_context') ?? loseExtension
      loseExtension?.loseContext()
    },
    restoreContext() {
      loseExtension?.restoreContext()
    },
    meter() {
      return meter.stats()
    },
    work() {
      return workMeter.stats()
    },
  })
  : () => {
      throw new Error('The world lab hook exists only in development builds')
    }
