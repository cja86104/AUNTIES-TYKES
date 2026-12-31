/**
 * The entrance modelled in Blender and its light (blueprint Phases 1 and 2), in the development
 * lab only: on the landing's real walk it draws without errors, its door opens
 * and leads to the login, and an export that cannot be read is reported
 * instead of drawn. Run with `npm run test:e2e -- e2e/candidate.spec.ts`.
 */
import { expect, test, type Page } from '@playwright/test'
import './labHook.ts'

const WALK = '/__world-lab?walk=1&candidate=1&date=2026-07-15&minutes=720'

async function openWalk(page: Page, url = WALK) {
  await page.goto(url)
  await page.waitForFunction(() => window.__world?.ready === true && window.__world.frames > 3, undefined, { timeout: 15_000 })
}

/** Scrolls to the end of the walk and waits for the door to fill its place on screen. */
async function toTheDoor(page: Page) {
  await page.evaluate(() => {
    const stage = document.querySelector('main > section')
    if (stage instanceof HTMLElement) window.scrollTo({ top: stage.offsetHeight - window.innerHeight, behavior: 'instant' })
  })
  const door = page.locator('[data-world] a[href="/login"]')
  // Measure on animation frames without a browser round trip for every sample.
  await page.waitForFunction(() => {
    const link = document.querySelector('[data-world] a[href="/login"]')
    return (link?.getBoundingClientRect().height ?? 0) > 300
  }, undefined, { timeout: 10_000 })
  return door
}

test('candidate: the walk draws with one context, no GL errors and no script errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openWalk(page)
  await toTheDoor(page)
  expect(await page.evaluate(() => window.__world?.contexts)).toBe(1)
  expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
  expect(errors).toEqual([])
})

test('candidate: builder link stays on screen at the curb and after rotation', async ({ page }) => {
  await openWalk(page)
  const link = page.locator('[data-world] a[target="_blank"]')
  await expect(link).toHaveAccessibleName(/Allen Code Co\./)
  await expect(link).toHaveAttribute('href', /^https:\/\/allencodeco\.com\//)
  await expect(link).toHaveAttribute('rel', 'noopener')
  await expect(link).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(link).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 390, height: 740 })
  await expect(link).toBeInViewport({ ratio: 1 })
})

test('candidate: reduced motion keeps the fallback without a canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(WALK)
  await expect(page.locator('main img[src="/hero-rainbow-wall.jpg"]')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('candidate: one click on the door opens it and goes to the login', async ({ page }) => {
  await openWalk(page)
  const door = await toTheDoor(page)
  await expect(door).toHaveAccessibleName('Parent login')
  await door.click()
  await expect(page).toHaveURL(/\/login$/)
})

test('candidate: the door works from the keyboard', async ({ page }) => {
  await openWalk(page)
  const door = await toTheDoor(page)
  await door.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/login$/)
})

test('candidate: it survives losing the graphics context', async ({ page }) => {
  await openWalk(page)
  await page.evaluate(() => window.__world?.loseContext())
  await page.waitForFunction(() => window.__world?.status === 'loading')
  await page.evaluate(() => window.__world?.restoreContext())
  await page.waitForFunction(() => window.__world?.status === 'ready', undefined, { timeout: 15_000 })
  expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
})

for (const [name, answer] of [
  ['a missing export', { status: 404, body: '' }],
  ['a damaged export', { status: 200, body: 'not an export at all' }],
] as const) {
  test(`candidate: ${name} is reported, not drawn`, async ({ page }) => {
    await page.route('**/entrance.bin*', (route) => route.fulfill(answer))
    await page.goto(WALK)
    await expect(page.getByTestId('candidate-failure')).toContainText('entrance.bin')
    await expect(page.locator('canvas')).toHaveCount(0)
  })
}

test('candidate: damaged architecture is identified before drawing', async ({ page }) => {
  await page.route('**/architecture.bin*', (route) => route.fulfill({ status: 200, body: 'truncated' }))
  await page.goto(WALK)
  await expect(page.getByTestId('candidate-failure')).toContainText('architecture.bin')
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('candidate: a missing tree layer is reported before drawing', async ({ page }) => {
  await page.route('**/trees.bin*', (route) => route.fulfill({ status: 404, body: '' }))
  await page.goto(WALK)
  await expect(page.getByTestId('candidate-failure')).toContainText('trees.bin')
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('candidate: a damaged garden is reported before drawing', async ({ page }) => {
  await page.route('**/garden.bin*', route => route.fulfill({ status: 200, body: 'truncated' }))
  await page.goto(WALK)
  await expect(page.getByTestId('candidate-failure')).toContainText('garden.bin')
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('candidate: keyboard login after dark with a missing photo', async ({ page }) => {
  await openWalk(page, WALK.replace('minutes=720', 'minutes=1290&texture=missing&open=closed'))
  const door = await toTheDoor(page)
  await door.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/login$/)
})

test('candidate: a damaged interior is reported before drawing', async ({ page }) => {
  await page.route('**/interior.bin*', route => route.fulfill({ status: 200, body: 'truncated' }))
  await page.goto(WALK)
  await expect(page.getByTestId('candidate-failure')).toContainText('interior.bin')
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('candidate: without candidate=1 no Blender export is fetched', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await page.goto('/__world-lab?walk=1&date=2026-07-15&minutes=720')
  await page.waitForFunction(() => window.__world?.ready === true, undefined, { timeout: 15_000 })
  expect(asked.filter((url) => /(?:entrance|architecture|trees|garden|interior)\.bin/.test(url))).toEqual([])
})

/** Mean brightness, 0 to 1, of a small patch round a point of the picture. */
async function brightness(page: Page, x: number, y: number): Promise<number> {
  const bytes = await page.evaluate(([nx, ny]) => window.__world?.pixels(nx, ny, 12, 12) ?? [], [x, y] as const)
  let sum = 0
  for (let i = 0; i < bytes.length; i += 4) sum += 0.2126 * (bytes[i] ?? 0) + 0.7152 * (bytes[i + 1] ?? 0) + 0.0722 * (bytes[i + 2] ?? 0)
  return sum / Math.max(1, bytes.length / 4) / 255
}

async function anchorAt(page: Page, name: string): Promise<[number, number]> {
  const point = await page.evaluate((anchor) => window.__world?.anchor(anchor) ?? null, name)
  if (point === null) throw new Error(`no anchor ${name}`)
  return point
}

/** The door sign's patch between its lettering and its lower edge, at the end of the walk. */
async function signFoot(page: Page, date: string, minutes: number, extra = ''): Promise<number> {
  await page.goto(`/__world-lab?walk=1&candidate=1&date=${date}&minutes=${minutes}${extra}`)
  await page.waitForFunction(() => window.__world?.ready === true && window.__world.frames > 3, undefined, { timeout: 15_000 })
  await toTheDoor(page)
  await page.waitForTimeout(400)
  const [x] = await anchorAt(page, 'door')
  const [, top] = await anchorAt(page, 'doorTopLeft')
  const [, bottom] = await anchorAt(page, 'doorBottomRight')
  // 1.36 up a door that runs from 0.25 to 2.25.
  return brightness(page, x, bottom + (top - bottom) * 0.555)
}

test('candidate light: the awning shades the sign at summer noon and lets the low winter sun under it', async ({ page }) => {
  // Two full-screen worlds, one after the other, are slow without a real graphics card.
  test.setTimeout(90_000)
  const summer = await signFoot(page, '2026-07-15', 794)
  const winter = await signFoot(page, '2026-01-15', 737)
  expect(winter).toBeGreaterThan(summer + 0.05)
  // Shaded, but still easy to read against its dark lettering.
  expect(summer).toBeGreaterThan(0.55)
})

test('candidate light: the welcome stays bright enough to read after dark', async ({ page }) => {
  expect(await signFoot(page, '2026-07-15', 1290)).toBeGreaterThan(0.45)
})

test('candidate light: both lightings run on the same entrance without GL errors', async ({ page }) => {
  // Two full-screen worlds, one after the other, are slow without a real graphics card.
  test.setTimeout(90_000)
  for (const extra of ['', '&light=old']) {
    await signFoot(page, '2026-07-15', 794, extra)
    expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
    expect(await page.evaluate(() => window.__world?.contexts)).toBe(1)
  }
})
