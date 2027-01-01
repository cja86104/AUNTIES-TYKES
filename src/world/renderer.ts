/**
 * The WebGL2 renderer (Tykes World T2.2; the Yard upgrade, 2026-12-31). Browser
 * only. One context, four programs: sky, scene, the sun's shadow map (drawn
 * again only when something that casts a shadow moved) and particles.
 * Everything the moment changes (sky, season, sign, objects) arrives as one
 * uniform block (renderState.ts), so the clock and the app's data change the
 * picture without rebuilding any geometry. Live weather is laid over that
 * block here, on every frame it is easing (weather.ts, weatherLook.ts).
 */
import { drawChalk } from './chalk.ts'
import { chalkDay, discovery } from './journey.ts'
import { STRIDE, type SceneBuffer } from './geometry.ts'
import { effectiveFov, transformPoint, viewProjectionFor, type Camera } from './matrix.ts'
import { PALETTE } from './palette.ts'
import { PARTICLE_BUDGET, PARTICLE_STRIDE, particleLayout, type ParticleKind } from './particles.ts'
import { coverUv, type Rect } from './decals.ts'
import { packRenderState, RENDER_STATE_LENGTH } from './renderState.ts'
import { BULB_COLORS } from './stringLights.ts'
import type { LetterRow } from './lettering.ts'
import { letteringFaces, type LetterFrame, type Lettering } from './sceneSpec.ts'
import type { RenderState, Rgb, Tier, Vec3 } from './types.ts'
import { NO_WEATHER, type Shown, type WeatherModel } from './weather.ts'
import {
  FLAKE_KIND,
  PARTICLE_FRAGMENT,
  PARTICLE_VERTEX,
  RAIN_KIND,
  SCENE_FRAGMENT,
  SCENE_VERTEX,
  SHADOW_FRAGMENT,
  SHADOW_VERTEX,
  SKY_FRAGMENT,
  SKY_VERTEX,
} from './shaders.ts'
import { breezeFor, falling, fogFor, weatherSky } from './weatherLook.ts'
import { SHADOW_SIZE, shadowMatrix, shadowStale, shadowStrength, sunOf } from './shadow.ts'

export interface ParticleBatch {
  kind: ParticleKind
  data: Float32Array
  /** The box this kind moves in (leaves stay round the tree, snow fills the yard). */
  bounds: { min: Vec3; max: Vec3 }
}

export interface WorldRenderer {
  readonly canvas: HTMLCanvasElement
  readonly gl: WebGL2RenderingContext
  setScene(scene: SceneBuffer, porchLight?: Vec3): void
  setState(state: RenderState): void
  setFog(near: number, far: number): void
  setParticles(batches: readonly ParticleBatch[]): void
  /** The string lights' bulbs, in the particle stride (null: none showing). */
  setBulbs(bulbs: Float32Array | null): void
  /** Where the photo's frame is (a front-facing plane). */
  setDecals(next: { photo: Rect }): void
  /** The lettered faces (null: the scene has none). */
  setLettering(frames: Lettering | null): void
  /** The front door's hinge, for the door that swings open. */
  setDoorHinge(hinge: Vec3): void
  /** The porch-wall photo (null: the palette wall color shows). */
  setPhoto(texture: WebGLTexture | null, imageAspect: number): void
  /** The signs' words and their texture rows (null: plain faces). */
  setLetters(letters: { texture: WebGLTexture; rows: readonly LetterRow[] } | null): void
  render(camera: Camera, timeMs: number): void
  resize(cssWidth: number, cssHeight: number, dpr: number): void
  /** Average color of a 3×3 block at (nx, ny) in 0..1, top-left origin, after drawing the last frame again. */
  probe(nx: number, ny: number): readonly [number, number, number, number]
  /** RGBA bytes of a width × height block centred on (nx, ny), rows from the top, after drawing the last frame again. */
  readBox(nx: number, ny: number, width: number, height: number): Uint8Array
  destroy(): void
}

/** What the renderer asks about the moment itself. */
export interface Surroundings {
  /** The date in the yard (yyyy-MM-dd), for the week's chalk drawings. */
  today: () => string
  weather: WeatherModel
  /** The share of the particle budget the governor allows just now. */
  scale: () => number
}

const KIND_INDEX: Readonly<Record<ParticleKind, number>> = { leaf: 0, petal: 1, snow: 2, mote: 3, firefly: 4 }
/** The particle program's kind for string-light bulbs (shaders.ts uKind 5). */
const BULB_KIND = 5

/** Render-state slots after the door (renderState.ts, vec4 9) that the weather fills. */
const WEATHER_SLOT = { cloud: 37, wet: 38, wind: 39 } as const
/** The box round the visitor that rain and live snow fall through: width, height, depth, and how far ahead of them it sits. */
const WEATHER_ROOM = { width: 10, height: 5.5, ahead: 4 } as const

const KIND_COLORS: Readonly<Record<ParticleKind, readonly [Rgb, Rgb, Rgb]>> = {
  leaf: [PALETTE.canopyGold, PALETTE.canopyOrange, PALETTE.canopyRose],
  petal: [PALETTE.blossom, PALETTE.canopyRose, PALETTE.blossom],
  snow: [PALETTE.snow, PALETTE.snow, PALETTE.snow],
  mote: [PALETTE.window, PALETTE.window, PALETTE.sunDay],
  firefly: [PALETTE.window, PALETTE.canopyGold, PALETTE.window],
}

function compile(gl: WebGL2RenderingContext, type: number, source: string, name: string): WebGLShader {
  const shader = gl.createShader(type)
  if (shader === null) throw new Error(`Could not create the ${name} shader`)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(shader) ?? ''
    gl.deleteShader(shader)
    throw new Error(`The ${name} shader did not compile:\n${log}`)
  }
  return shader
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string, name: string): WebGLProgram {
  const p = gl.createProgram()
  if (p === null) throw new Error(`Could not create the ${name} program`)
  const vs = compile(gl, gl.VERTEX_SHADER, vertex, `${name} vertex`)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment, `${name} fragment`)
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (gl.getProgramParameter(p, gl.LINK_STATUS) !== true && !gl.isContextLost()) {
    throw new Error(`The ${name} program did not link:\n${gl.getProgramInfoLog(p) ?? ''}`)
  }
  return p
}

function locations<K extends string>(gl: WebGL2RenderingContext, p: WebGLProgram, names: readonly K[]): Record<K, WebGLUniformLocation | null> {
  const out = {} as Record<K, WebGLUniformLocation | null>
  for (const name of names) out[name] = gl.getUniformLocation(p, name)
  return out
}

const flat = (colors: readonly Rgb[]): Float32Array => new Float32Array(colors.flatMap((c) => [c[0], c[1], c[2]]))

/** Where a point far out on the level horizon, straight ahead, lands on screen (0 bottom, 1 top). */
function horizonOnScreen(camera: Camera, viewProj: Float32Array): number {
  const dx = camera.target[0] - camera.eye[0]
  const dz = camera.target[2] - camera.eye[2]
  const length = Math.hypot(dx, dz) || 1
  const far: Vec3 = [camera.eye[0] + (dx / length) * 1000, camera.eye[1], camera.eye[2] + (dz / length) * 1000]
  const clip = transformPoint(viewProj, far)
  if (clip[3] <= 0) return 0
  return Math.max(0, Math.min(0.95, (clip[1] / clip[3] + 1) / 2))
}

export function createWorldRenderer(canvas: HTMLCanvasElement, tier: Tier, { today, weather, scale }: Surroundings): WorldRenderer {
  const context = canvas.getContext('webgl2', {
    antialias: tier !== 'low',
    alpha: false,
    depth: true,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'default',
  })
  if (context === null) throw new Error('WebGL2 is not available')
  const gl: WebGL2RenderingContext = context

  const sky = program(gl, SKY_VERTEX, SKY_FRAGMENT, 'sky')
  const scene = program(gl, SCENE_VERTEX, SCENE_FRAGMENT, 'scene')
  const shade = program(gl, SHADOW_VERTEX, SHADOW_FRAGMENT, 'shadow')
  const particles = program(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT, 'particles')
  const skyU = locations(gl, sky, ['uState', 'uTime', 'uHorizon', 'uView'] as const)
  const sceneU = locations(gl, scene, [
    'uState', 'uViewProj', 'uTime', 'uEye', 'uFogRange', 'uCanopy', 'uBlossom', 'uMaple', 'uSnow', 'uWindowDark', 'uSignOff',
    'uPhoto', 'uHasPhoto', 'uPhotoRect', 'uPhotoUv', 'uDoorHinge', 'uPorchLight',
    'uLetters', 'uHasLetters', 'uLetterCenter', 'uLetterFrame', 'uLetterRow',
    'uChalk', 'uWear', 'uMotion', 'uShadow', 'uShadowMatrix', 'uShadowStrength', 'uShadowTexel',
  ] as const)
  const shadeU = locations(gl, shade, ['uState', 'uViewProj', 'uDoorHinge'] as const)
  const particleU = locations(gl, particles, [
    'uState', 'uViewProj', 'uTime', 'uKind', 'uMin', 'uMax', 'uPixelScale', 'uColors', 'uEye', 'uViewport', 'uPorchLight',
  ] as const)

  const skyVao = gl.createVertexArray()
  const sceneVao = gl.createVertexArray()
  const sceneVbo = gl.createBuffer()
  const sceneIbo = gl.createBuffer()
  const particleVao = gl.createVertexArray()
  const particleVbo = gl.createBuffer()
  const bulbVao = gl.createVertexArray()
  const bulbVbo = gl.createBuffer()
  const dropVao = gl.createVertexArray()
  const dropVbo = gl.createBuffer()

  gl.bindVertexArray(sceneVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, sceneVbo)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sceneIbo)
  const bytes = STRIDE * 4
  const attribute = (location: number, size: number, offset: number, stride: number) => {
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4)
  }
  attribute(0, 3, 0, bytes)
  attribute(1, 3, 3, bytes)
  attribute(2, 3, 6, bytes)
  attribute(3, 1, 9, bytes)
  attribute(4, 1, 10, bytes)

  // Seasonal particles, bulbs, and rain and snow share one layout: position, phase, speed, size, color.
  for (const [vao, vbo] of [[particleVao, particleVbo], [bulbVao, bulbVbo], [dropVao, dropVbo]] as const) {
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    ;[0, 3, 4, 5, 6].forEach((offset, i) => attribute(i, i === 0 ? 3 : 1, offset, PARTICLE_STRIDE * 4))
  }
  // Every drop and flake the tier may ever draw, uploaded once: easing only changes how many are drawn.
  const drops = PARTICLE_BUDGET[tier]
  gl.bufferData(gl.ARRAY_BUFFER, particleLayout('snow', drops, 7, { min: [0, 0, 0], max: [WEATHER_ROOM.width, WEATHER_ROOM.height, WEATHER_ROOM.width] }), gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  let bulbCount = 0

  gl.useProgram(scene)
  gl.uniform3fv(sceneU.uCanopy, flat([PALETTE.canopyGreen, PALETTE.canopyGold, PALETTE.canopyOrange, PALETTE.canopyRose]))
  gl.uniform3fv(sceneU.uBlossom, flat([PALETTE.blossom]))
  gl.uniform3fv(sceneU.uMaple, flat([PALETTE.mapleSpring, PALETTE.mapleAutumn]))
  gl.uniform3fv(sceneU.uSnow, flat([PALETTE.snow]))
  gl.uniform3fv(sceneU.uWindowDark, flat([PALETTE.windowDark]))
  gl.uniform3fv(sceneU.uSignOff, flat([PALETTE.roof]))
  gl.uniform1i(sceneU.uPhoto, 0)
  gl.uniform1i(sceneU.uLetters, 2)
  gl.uniform1i(sceneU.uShadow, 3)
  gl.uniform1i(sceneU.uChalk, 4)
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const chalk = gl.createTexture()
  if (!chalk) throw new Error('Unable to allocate the driveway chalk texture')
  let nextCheck = 0
  let paintedWeek: number | undefined
  let chalkWet = 0
  let age = 0
  function updateChalk() {
    const now = Date.now()
    if (now < nextCheck) return
    const day = chalkDay(today())
    nextCheck = now + 60000 - now % 60000
    age = day.age
    if (paintedWeek === day.week) return
    gl.bindTexture(gl.TEXTURE_2D, chalk)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawChalk(day.week))
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    paintedWeek = day.week
  }

  // The sun's shadow map: depth only, compared and smoothed by the hardware.
  const shadowSize = Math.min(SHADOW_SIZE[tier], Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)))
  const shadowMap = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, shadowMap)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, shadowSize, shadowSize)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
  const shadowTarget = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  const shadowReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.bindTexture(gl.TEXTURE_2D, null)
  if (!shadowReady && !gl.isContextLost()) throw new Error('The shadow map cannot be drawn on this device')
  let shadowState: Float32Array | null = null
  let shadowView: Float32Array = shadowMatrix([0, 1, 0])

  // A 1×1 stand-in so both samplers are always complete, even before (or
  // without) the real pictures.
  const blank = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, blank)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]))
  gl.bindTexture(gl.TEXTURE_2D, null)
  let photo: WebGLTexture | null = null
  let letters: { texture: WebGLTexture; rows: readonly LetterRow[] } | null = null
  let lettering: Lettering | null = null

  let indexCount = 0
  let state: Float32Array = new Float32Array(RENDER_STATE_LENGTH)
  let fog: [number, number] = [20, 60]
  let ranges: { kind: ParticleKind; first: number; count: number; bounds: { min: Vec3; max: Vec3 } }[] = []
  let last: { camera: Camera; timeMs: number } | null = null
  let decals: { photo: Rect } = { photo: [0, 0, 1, 1] }
  const letterFrame = (frame: LetterFrame) => [Math.cos(frame.turn), Math.sin(frame.turn), frame.width, frame.height]
  let photoUv: readonly [number, number, number, number] = [1, 1, 0, 0]
  let doorHinge: Vec3 = [0, 0, 0]

  // The live weather, laid over the calendar's state on every frame it is easing.
  let calendar: RenderState | null = null
  let shown: Shown = NO_WEATHER
  let drift = 0
  let lastFrame = 0
  function takeWeather(changed: boolean) {
    const next = weather.at(Date.now())
    if (calendar === null || (!changed && next === shown)) return
    shown = next
    state = packRenderState({ ...calendar, sky: weatherSky(calendar.sky, shown) })
    state[WEATHER_SLOT.cloud] = shown.cloud
    state[WEATHER_SLOT.wet] = shown.wet
    state[WEATHER_SLOT.wind] = shown.wind
  }

  /** Draws the yard from the sun, if what casts shadows has changed since the last time. */
  const drawShadow = () => {
    const sun = sunOf(state)
    if (indexCount === 0 || shadowStrength(sun) <= 0 || !shadowStale(shadowState, state)) return
    shadowState = state
    shadowView = shadowMatrix(sun)
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget)
    gl.viewport(0, 0, shadowSize, shadowSize)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.disable(gl.BLEND)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(1.5, 2)
    gl.useProgram(shade)
    gl.uniform4fv(shadeU.uState, state)
    gl.uniformMatrix4fv(shadeU.uViewProj, false, shadowView)
    gl.uniform3f(shadeU.uDoorHinge, doorHinge[0], doorHinge[1], doorHinge[2])
    gl.bindVertexArray(sceneVao)
    gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0)
    gl.bindVertexArray(null)
    gl.disable(gl.POLYGON_OFFSET_FILL)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  const draw = (camera: Camera, timeMs: number) => {
    drawShadow()
    last = { camera, timeMs }
    const time = (timeMs / 1000) % 3600
    const aspect = canvas.width / Math.max(1, canvas.height)
    const viewProj = viewProjectionFor(camera, aspect)
    const tall = Math.tan((effectiveFov(camera, aspect) * Math.PI) / 360)
    const fogNow = fogFor(fog, shown)

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.useProgram(sky)
    gl.uniform4fv(skyU.uState, state)
    gl.uniform1f(skyU.uTime, time)
    gl.uniform1f(skyU.uHorizon, horizonOnScreen(camera, viewProj))
    gl.uniform4f(skyU.uView, Math.atan2(camera.target[0] - camera.eye[0], camera.target[2] - camera.eye[2]) * -1, tall * aspect, tall, drift)
    gl.bindVertexArray(skyVao)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    if (indexCount > 0) {
      gl.useProgram(scene)
      gl.uniform4fv(sceneU.uState, state)
      gl.uniformMatrix4fv(sceneU.uViewProj, false, viewProj)
      gl.uniform1f(sceneU.uTime, motion.matches ? 0 : time)
      gl.uniform2f(sceneU.uMotion, motion.matches ? 0 : breezeFor(shown), discovery(time, tier, motion.matches))
      gl.uniform3f(sceneU.uEye, camera.eye[0], camera.eye[1], camera.eye[2])
      gl.uniform2f(sceneU.uFogRange, fogNow[0], fogNow[1])
      gl.uniform3f(sceneU.uDoorHinge, doorHinge[0], doorHinge[1], doorHinge[2])
      gl.uniform1f(sceneU.uHasPhoto, photo === null ? 0 : 1)
      gl.uniform4f(sceneU.uPhotoRect, decals.photo[0], decals.photo[1], decals.photo[2], decals.photo[3])
      gl.uniform4f(sceneU.uPhotoUv, photoUv[0], photoUv[1], photoUv[2], photoUv[3])
      gl.uniform1f(sceneU.uHasLetters, letters !== null && lettering !== null ? 1 : 0)
      if (letters !== null && lettering !== null) {
        const faces = letteringFaces(lettering)
        const rows = letters.rows
        gl.uniform3fv(sceneU.uLetterCenter, new Float32Array(faces.flatMap((face) => [face.center[0], face.center[1], face.center[2]])))
        gl.uniform4fv(sceneU.uLetterFrame, new Float32Array(faces.flatMap(letterFrame)))
        gl.uniform2fv(sceneU.uLetterRow, new Float32Array(faces.flatMap((_, i) => [rows[i]?.v0 ?? 0, rows[i]?.vHeight ?? 0])))
      }
      gl.activeTexture(gl.TEXTURE4)
      updateChalk()
      gl.bindTexture(gl.TEXTURE_2D, chalk)
      gl.uniform2f(sceneU.uWear, age, Math.max(chalkWet, shown.wet))
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, photo ?? blank)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, letters?.texture ?? blank)
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D, shadowMap)
      gl.uniformMatrix4fv(sceneU.uShadowMatrix, false, shadowView)
      gl.uniform1f(sceneU.uShadowStrength, shadowStrength(sunOf(state)))
      gl.uniform1f(sceneU.uShadowTexel, 1 / shadowSize)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindVertexArray(sceneVao)
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0)
    }

    const counts: Record<ParticleKind, number> = { leaf: 0, petal: 0, snow: 0, mote: 0, firefly: 0 }
    for (const range of ranges) counts[range.kind] = range.count
    const now = falling(counts, shown, tier, scale())
    if (ranges.length > 0 || bulbCount > 0 || now.rain > 0 || now.snow > 0) {
      gl.depthMask(false)
      gl.useProgram(particles)
      gl.uniform4fv(particleU.uState, state)
      gl.uniformMatrix4fv(particleU.uViewProj, false, viewProj)
      gl.uniform1f(particleU.uTime, time)
      gl.uniform1f(particleU.uPixelScale, canvas.height / 2 / tall)
      if (bulbCount > 0) {
        gl.uniform1i(particleU.uKind, BULB_KIND)
        gl.uniform3fv(particleU.uColors, flat(BULB_COLORS))
        gl.bindVertexArray(bulbVao)
        gl.drawArrays(gl.POINTS, 0, bulbCount)
      }
      gl.bindVertexArray(particleVao)
      for (const range of ranges) {
        gl.uniform1i(particleU.uKind, KIND_INDEX[range.kind])
        gl.uniform3f(particleU.uMin, range.bounds.min[0], range.bounds.min[1], range.bounds.min[2])
        gl.uniform3f(particleU.uMax, range.bounds.max[0], range.bounds.max[1], range.bounds.max[2])
        gl.uniform3fv(particleU.uColors, flat(KIND_COLORS[range.kind]))
        gl.drawArrays(gl.POINTS, range.first, now.seasonal[range.kind])
      }
      if (now.rain > 0 || now.snow > 0) {
        const { width, height, ahead } = WEATHER_ROOM
        const dx = camera.target[0] - camera.eye[0]
        const dz = camera.target[2] - camera.eye[2]
        const length = Math.hypot(dx, dz) || 1
        const x = camera.eye[0] + (dx / length) * ahead - width / 2
        const z = camera.eye[2] + (dz / length) * ahead - width / 2
        gl.uniform3f(particleU.uMin, x, 0, z)
        gl.uniform3f(particleU.uMax, x + width, height, z + width)
        gl.uniform3f(particleU.uEye, camera.eye[0], camera.eye[1], camera.eye[2])
        gl.uniform2f(particleU.uViewport, canvas.width, canvas.height)
        gl.uniform3fv(particleU.uColors, flat(KIND_COLORS.snow))
        gl.bindVertexArray(dropVao)
        if (now.rain > 0) {
          gl.uniform1i(particleU.uKind, RAIN_KIND)
          gl.drawArrays(gl.POINTS, 0, now.rain)
        }
        if (now.snow > 0) {
          // From the other end of the same buffer, so sleet's rain and snow never share a place.
          gl.uniform1i(particleU.uKind, FLAKE_KIND)
          gl.drawArrays(gl.POINTS, drops - now.snow, now.snow)
        }
      }
      gl.depthMask(true)
    }
    gl.bindVertexArray(null)
  }

  return {
    canvas,
    gl,
    setScene(buffer, porchLight) {
      for (const [lamp, at] of [[scene, sceneU.uPorchLight], [particles, particleU.uPorchLight]] as const) {
        gl.useProgram(lamp)
        if (porchLight) gl.uniform4f(at, ...porchLight, 1)
        else gl.uniform4f(at, 0, 0, 0, 0)
      }
      gl.bindVertexArray(sceneVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, sceneVbo)
      gl.bufferData(gl.ARRAY_BUFFER, buffer.vertices, gl.STATIC_DRAW)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sceneIbo)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, buffer.indices, gl.STATIC_DRAW)
      gl.bindVertexArray(null)
      indexCount = buffer.indices.length
      shadowState = null
    },
    setState(next) {
      chalkWet = Math.min(1, Math.max(0, next.flags['wetness'] ?? 0))
      calendar = next
      takeWeather(true)
    },
    setFog(near, far) {
      fog = [near, far]
    },
    setDecals(next) {
      decals = next
    },
    setLettering(frames) {
      lettering = frames
    },
    setDoorHinge(hinge) {
      doorHinge = hinge
      shadowState = null
    },
    setPhoto(texture, imageAspect) {
      photo = texture
      const [x0, y0, x1, y1] = decals.photo
      photoUv = coverUv(imageAspect, Math.abs(x1 - x0) / Math.max(0.001, Math.abs(y1 - y0)))
    },
    setLetters(next) {
      if (letters !== null && letters.texture !== next?.texture && !gl.isContextLost()) gl.deleteTexture(letters.texture)
      letters = next
    },
    setParticles(batches) {
      const total = batches.reduce((n, batch) => n + batch.data.length, 0)
      const data = new Float32Array(total)
      ranges = []
      let at = 0
      for (const batch of batches) {
        data.set(batch.data, at)
        const count = batch.data.length / PARTICLE_STRIDE
        if (count > 0) ranges.push({ kind: batch.kind, first: at / PARTICLE_STRIDE, count, bounds: batch.bounds })
        at += batch.data.length
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, particleVbo)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    },
    setBulbs(bulbs) {
      bulbCount = bulbs === null ? 0 : bulbs.length / PARTICLE_STRIDE
      if (bulbs === null) return
      gl.bindBuffer(gl.ARRAY_BUFFER, bulbVbo)
      gl.bufferData(gl.ARRAY_BUFFER, bulbs, gl.STATIC_DRAW)
    },
    render(camera, timeMs) {
      if (gl.isContextLost()) return
      const gap = lastFrame === 0 ? 0 : timeMs - lastFrame
      lastFrame = timeMs
      if (gap > 0 && gap < 250) {
        // Added up rather than read off the clock, so a change of wind never makes the cloud jump.
        drift += (gap / 1000) * (0.006 + 0.03 * shown.wind)
      }
      takeWeather(false)
      draw(camera, timeMs)
    },
    resize(cssWidth, cssHeight, dpr) {
      const width = Math.max(1, Math.round(cssWidth * dpr))
      const height = Math.max(1, Math.round(cssHeight * dpr))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
    },
    // Pixel reads exist for the dev lab and the e2e tests only; production
    // builds replace import.meta.env.DEV with false and drop them.
    probe: import.meta.env.DEV ? (nx: number, ny: number): readonly [number, number, number, number] => {
      if (last === null || gl.isContextLost()) return [0, 0, 0, 0]
      draw(last.camera, last.timeMs)
      const x = Math.min(canvas.width - 3, Math.max(0, Math.round(nx * canvas.width) - 1))
      const y = Math.min(canvas.height - 3, Math.max(0, Math.round((1 - ny) * canvas.height) - 1))
      const pixels = new Uint8Array(9 * 4)
      gl.readPixels(x, y, 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      const sum = [0, 0, 0, 0]
      for (let i = 0; i < 9; i += 1) for (let c = 0; c < 4; c += 1) sum[c] = (sum[c] ?? 0) + (pixels[i * 4 + c] ?? 0)
      return [(sum[0] ?? 0) / 2295, (sum[1] ?? 0) / 2295, (sum[2] ?? 0) / 2295, (sum[3] ?? 0) / 2295]
    } : () => [0, 0, 0, 0],
    readBox: import.meta.env.DEV ? (nx: number, ny: number, width: number, height: number): Uint8Array => {
      if (last === null || gl.isContextLost()) return new Uint8Array(0)
      draw(last.camera, last.timeMs)
      const w = Math.max(1, Math.min(canvas.width, Math.round(width)))
      const h = Math.max(1, Math.min(canvas.height, Math.round(height)))
      const x = Math.min(canvas.width - w, Math.max(0, Math.round(nx * canvas.width - w / 2)))
      const y = Math.min(canvas.height - h, Math.max(0, Math.round((1 - ny) * canvas.height - h / 2)))
      const pixels = new Uint8Array(w * h * 4)
      gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    } : () => new Uint8Array(0),
    destroy() {
      if (gl.isContextLost()) return
      gl.deleteBuffer(sceneVbo)
      gl.deleteBuffer(sceneIbo)
      gl.deleteBuffer(particleVbo)
      gl.deleteBuffer(bulbVbo)
      gl.deleteBuffer(dropVbo)
      gl.deleteVertexArray(bulbVao)
      gl.deleteVertexArray(dropVao)
      gl.deleteVertexArray(skyVao)
      gl.deleteVertexArray(sceneVao)
      gl.deleteVertexArray(particleVao)
      gl.deleteProgram(sky)
      gl.deleteProgram(scene)
      gl.deleteProgram(particles)
      gl.deleteProgram(shade)
      gl.deleteFramebuffer(shadowTarget)
      gl.deleteTexture(shadowMap)
      gl.deleteTexture(chalk)
      gl.deleteTexture(blank)
      if (photo !== null) gl.deleteTexture(photo)
      if (letters !== null) gl.deleteTexture(letters.texture)
    },
  }
}
