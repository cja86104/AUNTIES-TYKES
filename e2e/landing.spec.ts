/**
 * The landing with the world (Tykes World T3.3). Off by default for every
 * visitor; ?world=1&variant=a previews the hero card and &variant=b the
 * walk-up (the default preview since Chris chose it). Run with `npm run test:e2e -- e2e/landing.spec.ts`.
 */
import { existsSync, readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { restCamera, yardCamera } from '../src/world/camera.ts'

const HEADLINE = "Welcome to your Auntie's Tykes portal."

async function waitForWorld(page: Page) {
  await expect(page.locator('[data-world-status="ready"]')).toHaveCount(1, { timeout: 15_000 })
}

interface ShiftStore {
  __cls: number
  __clsSources: string[]
}

interface ShiftRect {
  x: number
  y: number
  width: number
  height: number
}

type ShiftEntry = PerformanceEntry & {
  value: number
  hadRecentInput: boolean
  sources: { node: Node | null; previousRect: ShiftRect; currentRect: ShiftRect }[]
}

/** Sums layout shift, and notes which elements moved so a failure says what. */
async function trackLayoutShift(page: Page) {
  await page.addInitScript(() => {
    const store = window as unknown as ShiftStore
    store.__cls = 0
    store.__clsSources = []
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as ShiftEntry[]) {
        if (entry.hadRecentInput) continue
        store.__cls += entry.value
        // What moved, how (previous → current box), when, and whether the web
        // fonts had arrived: enough to tell a font swap from a layout change.
        const box = (r: ShiftRect) => `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}×${Math.round(r.height)}`
        const moved = entry.sources.map((source) => {
          const element = source.node instanceof Element ? source.node : source.node?.parentElement
          const name = element ? `${element.tagName.toLowerCase()}.${String(element.className).split(' ').slice(0, 3).join('.')}` : '?'
          return `${name} [${box(source.previousRect)} → ${box(source.currentRect)}]`
        })
        store.__clsSources.push(`${entry.value.toFixed(4)} at ${Math.round(entry.startTime)} ms, fonts ${document.fonts.status}: ${moved.join(' + ')}`)
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
}

const cls = (page: Page) => page.evaluate(() => (window as unknown as ShiftStore).__cls)
const clsSources = (page: Page) => page.evaluate(() => (window as unknown as ShiftStore).__clsSources.join('\n'))

test('landing, world off: main markup equals the row-zero snapshot', async ({ page }, testInfo) => {
  await page.goto('/?world=0')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  const file = `e2e/snapshots/home-plain.${testInfo.project.name}.html`
  expect(existsSync(file)).toBe(true)
  expect(await page.locator('main').innerHTML()).toBe(readFileSync(file, 'utf8'))
})

test('landing A: headline, paragraph, both buttons, photo alt and note are present with unchanged text', async ({ page }) => {
  await page.goto('/?world=1&variant=a')
  await waitForWorld(page)
  const main = page.getByRole('main')
  await expect(main.locator('h1')).toHaveText(HEADLINE)
  await expect(main.getByText("This is your Family's spot to check in anytime")).toBeVisible()
  // The button, plus the front door's hotspot in the Yard.
  await expect(main.getByRole('link', { name: 'Parent login', exact: true })).toHaveCount(2)
  await expect(main.getByRole('link', { name: 'Get in touch', exact: true })).toHaveAttribute('href', '/contact')
  await expect(main.getByAltText(/A classroom wall at Auntie's Tykes/)).toHaveAttribute('src', '/hero-rainbow-wall.jpg')
  await expect(page.getByText('— AUNTIE')).toBeAttached()
  await expect(page.locator('canvas')).toHaveCount(1)
})

for (const [label, instant] of [['03:00', '2026-11-21T08:00:00Z'], ['12:00', '2026-11-21T17:00:00Z']] as const) {
  test(`landing B: same content present and legible at ${label}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(instant))
    await page.goto('/?world=1&variant=b')
    await waitForWorld(page)
    const main = page.getByRole('main')
    // The words are painted on the yard sign and the door sign; they stay in the page for screen readers.
    await expect(main.locator('h1')).toHaveText(HEADLINE)
    await expect(main.getByText("This is your Family's spot to check in anytime")).toBeAttached()
    // The hero's buttons gave way to the door and the nav (owner's call, 2026-12-09).
    await expect(main.getByRole('link', { name: 'Get in touch', exact: true })).toHaveCount(0)
    const nav = page.getByRole('navigation', { name: 'Main' })
    if (await nav.isVisible()) await expect(nav.getByRole('link', { name: 'Get in touch', exact: true })).toHaveAttribute('href', '/contact')
    await page.waitForTimeout(800)
    const results = await new AxeBuilder({ page }).include('main section').analyze()
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })
}

for (const query of ['?world=0', '?world=1&variant=a', '?world=1&variant=b']) {
  const name = query === '?world=0' ? 'world off' : query.includes('variant=b') ? 'B' : 'A'
  test(`landing ${name}: CLS below 0.1`, async ({ page }) => {
    await trackLayoutShift(page)
    await page.goto(`/${query}`)
    if (query === '?world=0') await page.waitForLoadState('networkidle')
    else await waitForWorld(page)
    await page.waitForTimeout(1000)
    expect(await cls(page), `what moved:\n${await clsSources(page)}`).toBeLessThan(0.1)
  })
}

test('landing A: card height unchanged before and after the canvas appears', async ({ page }) => {
  await page.goto('/?world=1&variant=a')
  const card = page.locator('[data-world]')
  await expect(card).toHaveCount(1)
  const before = await card.boundingBox()
  await waitForWorld(page)
  await page.waitForTimeout(600)
  const after = await card.boundingBox()
  expect(before?.height).toBeGreaterThan(400)
  expect(after?.height).toBe(before?.height)
})

test('landing: the door hotspot links to /login and is keyboard reachable', async ({ page }) => {
  await page.goto('/?world=1&variant=a')
  await waitForWorld(page)
  const door = page.locator('[data-world] a[href="/login"]')
  await expect(door).toBeVisible()
  // No pill on the door: the link is the door itself, named for screen readers.
  await expect(door).toHaveAccessibleName('Parent login')
  await expect(door).toHaveText('')
  let reached = false
  for (let i = 0; i < 40 && !reached; i += 1) {
    await page.keyboard.press('Tab')
    reached = await door.evaluate((element) => element === document.activeElement)
  }
  expect(reached).toBe(true)
})

test('landing B: a "Walk up to the door" hint starts the walk and fades once it starts', async ({ page }) => {
  await page.goto('/?world=1&variant=b')
  await waitForWorld(page)
  const hint = page.getByRole('button', { name: 'Walk up to the door' })
  await expect(hint).toBeVisible()
  await hint.click()
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBeGreaterThan(200)
  await expect(hint).toHaveCount(0)
})

test('landing B: only the linked lawn sign credits the builder', async ({ page }) => {
  await page.goto('/?world=1&variant=b')
  await waitForWorld(page)
  const link = page.locator('a[href^="https://allencodeco.com/"]')
  await expect(link).toHaveCount(1)
  await expect(page.locator('[data-world="yard"] a[target="_blank"]')).toHaveCount(1)
  await expect(link).toBeVisible()
  await expect(link).toHaveAccessibleName(/Allen Code Co\./)
  await expect(link).toHaveAttribute('rel', 'noopener')
})

test('landing B: terminal graphics failure restores the plain hero and keeps the visit preference', async ({ page }) => {
  await page.goto('/?world=1&variant=b')
  await waitForWorld(page)
  const canvas = page.locator('[data-world="yard"] canvas')
  const loseContext = () => canvas.evaluate((element) => {
    if (!(element instanceof HTMLCanvasElement)) throw new Error('Expected the yard canvas')
    const extension = element.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    if (!extension) throw new Error('Browser cannot exercise WebGL context loss')
    extension.loseContext()
  })
  await loseContext()
  await expect(page.locator('[data-world-status="loading"]')).toHaveCount(1)
  await waitForWorld(page)
  await loseContext()
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'Parent login' })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Get in touch' })).toBeVisible()
  await expect(main.locator('[data-world], .sticky')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Walk up to the door' })).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('tykes:world'))).toBe('1')
})

test('landing, world off: no builder credit anywhere', async ({ page }) => {
  await page.goto('/?world=0')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('a[href^="https://allencodeco.com/"]')).toHaveCount(0)
})

test('landing B: the yard stays pinned for the whole walk (no blank screens)', async ({ page }) => {
  await page.goto('/?world=1&variant=b')
  await waitForWorld(page)
  const height = page.viewportSize()?.height ?? 800
  for (const screens of [0.5, 2, 3.95]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.round(height * screens))
    await page.waitForTimeout(250)
    const box = await page.locator('[data-world] canvas').boundingBox()
    expect(box, `canvas at ${screens} screens`).not.toBeNull()
    const viewportOffset = await page.evaluate(() => window.visualViewport?.offsetTop ?? 0)
    expect(Math.abs((box?.y ?? 999) + viewportOffset), `canvas top at ${screens} screens`).toBeLessThan(2)
    expect(box?.height ?? 0).toBeGreaterThan(height - 2)
  }
  // The walk has reached the door by the last pinned screen: the door is near the middle.
  const door = await page.locator('[data-world] a[href="/login"]').boundingBox()
  const width = page.viewportSize()?.width ?? 1440
  expect(door, 'the door at the end of the walk').not.toBeNull()
  expect(Math.abs((door?.x ?? 0) + (door?.width ?? 0) / 2 - width / 2), 'door centred').toBeLessThan(width * 0.15)
})

/** Notes where the camera stood for every frame the yard draws, from the very first one. */
async function trackCamera(page: Page) {
  await page.addInitScript(() => {
    const eyes: number[][] = []
    Reflect.set(window, '__eyes', eyes)
    const gl = WebGL2RenderingContext.prototype
    const names = new WeakMap<WebGLUniformLocation, string>()
    const find = Reflect.get(gl, 'getUniformLocation')
    gl.getUniformLocation = function (program, name) {
      const location = find.call(this, program, name)
      if (location !== null) names.set(location, name)
      return location
    }
    const send = Reflect.get(gl, 'uniform3f')
    gl.uniform3f = function (location, x, y, z) {
      if (location !== null && names.get(location) === 'uEye') eyes.push([x, y, z])
      send.call(this, location, x, y, z)
    }
  })
}

/** The first camera drawn since the last call, once one has been. */
async function firstEye(page: Page): Promise<number[]> {
  await page.waitForFunction(() => (Reflect.get(window, '__eyes') as number[][]).length > 0, undefined, { timeout: 15_000 })
  return page.evaluate(() => (Reflect.get(window, '__eyes') as number[][]).splice(0)[0] ?? [])
}

function expectEye(eye: number[], wanted: readonly number[]) {
  wanted.forEach((value, k) => expect(eye[k], `camera drawn at ${eye.join(', ')}`).toBeCloseTo(value, 2))
}

test('landing B: the very first frame already stands at the start of the walk', async ({ page }) => {
  await trackCamera(page)
  await page.goto('/?world=1&variant=b')
  expectEye(await firstEye(page), yardCamera(0).eye)

  // And again on coming back, when the world is still warm from the last visit.
  await waitForWorld(page)
  await page.evaluate(() => {
    window.history.pushState({}, '', '/contact')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page.locator('[data-world]')).toHaveCount(0)
  await page.evaluate(() => (Reflect.get(window, '__eyes') as number[][]).splice(0))
  await page.goBack()
  expectEye(await firstEye(page), yardCamera(0).eye)
})

test('landing A: the hero card still opens on its own view of the yard', async ({ page }) => {
  await trackCamera(page)
  await page.goto('/?world=1&variant=a')
  expectEye(await firstEye(page), restCamera('yard', 'window').eye)
})

test('landing B: one scroll carries past the doorstep without snapping back', async ({ page }) => {
  await page.goto('/?world=1&variant=b')
  await waitForWorld(page)
  // The entrance animation translates the stage's parent. Measure the door
  // once the walk is in its final position.
  await page.waitForFunction(() => {
    const parent = document.querySelector('main section')?.parentElement
    return parent && getComputedStyle(parent).transform === 'none'
  })
  const stop = await page.locator('main section').first().evaluate((stage) => {
    const panel = stage.firstElementChild
    if (!(panel instanceof HTMLElement)) throw new Error('Walk-up panel missing')
    return Math.round(window.scrollY + stage.getBoundingClientRect().bottom - panel.offsetHeight)
  })
  const afterScroll = await page.evaluate(async (doorY) => {
    window.scrollTo({ top: doorY + 220, behavior: 'instant' })
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    return window.scrollY
  }, stop)
  expect(afterScroll).toBeGreaterThan(stop + 100)
})

test('landing B: clicking the front door opens it, then goes to /login', async ({ page }) => {
  await page.goto('/?world=1&variant=b')
  await waitForWorld(page)
  const height = page.viewportSize()?.height ?? 800
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(height * 4))
  const door = page.locator('[data-world] a[href="/login"]')
  await expect(door).toBeVisible()
  await expect.poll(async () => (await door.boundingBox())?.width ?? 0).toBeGreaterThan(40)
  const started = Date.now()
  await door.click()
  await expect(page).toHaveURL(/\/login$/)
  // It waited for the door to swing (about 650 ms), not an instant jump.
  expect(Date.now() - started).toBeGreaterThan(450)
})

test('landing B: screenshots along the walk, for review', async ({ page }, info) => {
  // Full-screen WebGL screenshots are slow on a desktop-sized page.
  test.setTimeout(90_000)
  await page.goto('/?world=1&variant=b')
  await waitForWorld(page)
  const height = page.viewportSize()?.height ?? 800
  for (const [name, screens] of [['start', 0], ['middle', 2], ['door', 4]] as const) {
    await page.evaluate((y) => window.scrollTo(0, y), Math.round(height * screens))
    await page.waitForTimeout(700)
    await page.screenshot({ path: `e2e/screenshots/landing-b-${name}.${info.project.name}.png` })
  }
})
