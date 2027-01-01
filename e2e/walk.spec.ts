/**
 * The landing's real walk to the front door, in the development lab: it draws
 * without errors, the door opens and leads to the login, its light falls as it
 * should, and a yard file that cannot be read leaves the plain landing.
 * Run with `npm run test:e2e -- e2e/walk.spec.ts`.
 */
import { expect, test, type Page } from '@playwright/test'
import './labHook.ts'

const WALK = '/__world-lab?walk=1&date=2026-07-15&minutes=720'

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

test('walk: the walk draws with one context, no GL errors and no script errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openWalk(page)
  await toTheDoor(page)
  expect(await page.evaluate(() => window.__world?.contexts)).toBe(1)
  expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
  expect(errors).toEqual([])
})

test('walk: builder link stays on screen at the curb and after rotation', async ({ page }) => {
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

test('walk: reduced motion keeps the fallback without a canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(WALK)
  await expect(page.locator('main img[src="/hero-rainbow-wall.jpg"]')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('walk: one click on the door opens it and goes to the login', async ({ page }) => {
  await openWalk(page)
  const door = await toTheDoor(page)
  await expect(door).toHaveAccessibleName('Parent login')
  await door.click()
  await expect(page).toHaveURL(/\/login$/)
})

test('walk: the door works from the keyboard', async ({ page }) => {
  await openWalk(page)
  const door = await toTheDoor(page)
  await door.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/login$/)
})

test('walk: it survives losing the graphics context', async ({ page }) => {
  await openWalk(page)
  await page.evaluate(() => window.__world?.loseContext())
  await page.waitForFunction(() => window.__world?.status === 'loading')
  await page.evaluate(() => window.__world?.restoreContext())
  await page.waitForFunction(() => window.__world?.status === 'ready', undefined, { timeout: 15_000 })
  expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
})

for (const [name, answer] of [
  ['missing', { status: 404, body: '' }],
  ['damaged', { status: 200, body: 'not a yard at all' }],
] as const) {
  test(`walk: a ${name} yard file leaves the photo and no canvas`, async ({ page }) => {
    await page.route('**/yard*.bin*', (route) => route.fulfill(answer))
    await page.goto(WALK)
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect(page.locator('main img[src="/hero-rainbow-wall.jpg"]')).toBeVisible()
  })
}

test('walk: a browser that cannot unpack the yard gets the photo', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'DecompressionStream'))
  await page.goto(WALK)
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(page.locator('main img[src="/hero-rainbow-wall.jpg"]')).toBeVisible()
})

test('walk: while the yard is on its way the photo shows, and then the yard', async ({ page }) => {
  let send: () => void = () => undefined
  const held = new Promise<void>((resolve) => { send = resolve })
  await page.route('**/yard*.bin*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto(WALK)
  await expect(page.locator('main img[src="/hero-rainbow-wall.jpg"]')).toBeVisible()
  await page.waitForTimeout(1000)
  expect(await page.evaluate(() => window.__world?.frames)).toBe(0)
  send()
  await page.waitForFunction(() => window.__world?.ready === true, undefined, { timeout: 15_000 })
})

test('walk: keyboard login after dark with a missing photo', async ({ page }) => {
  await openWalk(page, WALK.replace('minutes=720', 'minutes=1290&texture=missing&open=closed'))
  const door = await toTheDoor(page)
  await door.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/login$/)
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
  await page.goto(`/__world-lab?walk=1&date=${date}&minutes=${minutes}${extra}`)
  await page.waitForFunction(() => window.__world?.ready === true && window.__world.frames > 3, undefined, { timeout: 15_000 })
  await toTheDoor(page)
  await page.waitForTimeout(400)
  const [x] = await anchorAt(page, 'door')
  const [, top] = await anchorAt(page, 'doorTopLeft')
  const [, bottom] = await anchorAt(page, 'doorBottomRight')
  // 1.36 up a door that runs from 0.25 to 2.25.
  return brightness(page, x, bottom + (top - bottom) * 0.555)
}

test('walk light: the awning shades the sign at summer noon and lets the low winter sun under it', async ({ page }) => {
  // Two full-screen worlds, one after the other, are slow without a real graphics card.
  test.setTimeout(90_000)
  const summer = await signFoot(page, '2026-07-15', 794)
  const winter = await signFoot(page, '2026-01-15', 737)
  expect(winter).toBeGreaterThan(summer + 0.05)
  // Shaded, but still easy to read against its dark lettering.
  expect(summer).toBeGreaterThan(0.55)
})

test('walk light: the welcome stays bright enough to read after dark', async ({ page }) => {
  expect(await signFoot(page, '2026-07-15', 1290)).toBeGreaterThan(0.45)
})
