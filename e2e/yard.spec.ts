/**
 * The Yard renders as the season, the clock and the app say (Tykes World
 * T3.2), in the lab at the landing's hero-card size. Pixel checks allow for
 * software rendering; the screenshots at the end are for Chris to review and
 * are not asserted. Run with `npm run test:e2e -- e2e/yard.spec.ts`.
 */
import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import './labHook.ts'

type Rgba = readonly [number, number, number, number]

const luma = ([r, g, b]: Rgba) => 0.2126 * r + 0.7152 * g + 0.0722 * b
/** Her Japanese maple's reds: burgundy, scarlet (2026-12-05 remodel). */
const red = (c: Rgba) => c[0] > 0.25 && c[0] > c[1] * 1.5 && c[0] > c[2] * 1.1
const near = (a: Rgba, b: Rgba) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

async function openYard(page: Page, query: string) {
  await page.goto(`/__world-lab?scene=yard&card=1&${query}`)
  await page.waitForFunction(() => window.__world?.ready === true && window.__world.frames > 3, undefined, { timeout: 15_000 })
}

async function atAnchor(page: Page, name: string): Promise<Rgba> {
  const point = await page.evaluate((anchor) => window.__world?.anchor(anchor) ?? null, name)
  expect(point, `anchor ${name}`).not.toBeNull()
  const c = await page.evaluate(([x, y]) => window.__world?.probe(x, y) ?? [0, 0, 0, 0], [point?.[0] ?? 0, point?.[1] ?? 0] as const)
  return [c[0], c[1], c[2], c[3]]
}

/** Share of maple-red pixels in a box around the tree. */
async function canopyCoverage(page: Page): Promise<number> {
  const point = await page.evaluate(() => window.__world?.anchor('tree') ?? null)
  expect(point).not.toBeNull()
  const bytes = await page.evaluate(([x, y]) => window.__world?.pixels(x, y, 90, 70) ?? [], [point?.[0] ?? 0, point?.[1] ?? 0] as const)
  let hits = 0
  for (let i = 0; i < bytes.length; i += 4) {
    const c: Rgba = [(bytes[i] ?? 0) / 255, (bytes[i + 1] ?? 0) / 255, (bytes[i + 2] ?? 0) / 255, 1]
    if (red(c)) hits += 1
  }
  return hits / Math.max(1, bytes.length / 4)
}

test('yard: her maple is red at the tree anchor in summer and in autumn', async ({ page }) => {
  for (const date of ['2027-07-10', '2026-10-20']) {
    await openYard(page, `date=${date}&minutes=720`)
    const pixel = await atAnchor(page, 'tree')
    expect(red(pixel), `${date}: ${pixel.map((x) => x.toFixed(3)).join(', ')}`).toBe(true)
  }
})

test('yard: canopy coverage falls from 2026-10-20 to 2026-11-21 to 2026-12-15', async ({ page }) => {
  // Three full loads of the Yard; give it the time three loads need on a busy machine.
  test.setTimeout(60_000)
  const coverage: number[] = []
  for (const date of ['2026-10-20', '2026-11-21', '2026-12-15']) {
    await openYard(page, `date=${date}&minutes=720`)
    coverage.push(await canopyCoverage(page))
  }
  const [october = 0, november = 0, december = 1] = coverage
  expect(october).toBeGreaterThan(november)
  expect(november).toBeGreaterThan(december)
  expect(december).toBeLessThan(0.05)
})

test('yard: roof pixel near-white on 2027-01-15, not on 2026-10-20', async ({ page }) => {
  const nearWhite = (c: Rgba) => Math.min(c[0], c[1], c[2]) > 0.7 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 0.2
  await openYard(page, 'date=2027-01-15&minutes=720')
  expect(nearWhite(await atAnchor(page, 'roof'))).toBe(true)
  await openYard(page, 'date=2026-10-20&minutes=720')
  expect(nearWhite(await atAnchor(page, 'roof'))).toBe(false)
})

/** The mean color of a box round an anchor: the windows have a room, toys and curtains behind the glass. */
async function meanAt(page: Page, name: string, width: number, height: number): Promise<Rgba> {
  const point = await page.evaluate((anchor) => window.__world?.anchor(anchor) ?? null, name)
  expect(point, `anchor ${name}`).not.toBeNull()
  const bytes = await page.evaluate(([x, y, w, h]) => window.__world?.pixels(x, y, w, h) ?? [], [point?.[0] ?? 0, point?.[1] ?? 0, width, height] as const)
  const mean = [0, 1, 2].map((k) => bytes.reduce((sum, value, i) => (i % 4 === k ? sum + value : sum), 0) / Math.max(1, bytes.length / 4) / 255)
  return [mean[0] ?? 0, mean[1] ?? 0, mean[2] ?? 0, 1]
}

test('yard: window warm at 10:00 open, dim at 21:00 closed', async ({ page }) => {
  await openYard(page, 'date=2026-11-21&minutes=600&open=open')
  const lit = await meanAt(page, 'window', 40, 12)
  expect(lit[0]).toBeGreaterThan(lit[2])
  expect(luma(lit)).toBeGreaterThan(0.55)
  await openYard(page, 'date=2026-11-21&minutes=1260&open=closed')
  expect(luma(await meanAt(page, 'window', 40, 12))).toBeLessThan(luma(lit) - 0.2)
})

/** Share of dark (board) and pink (lettering) pixels in a box around an anchor. */
async function lettering(page: Page, name: string, width: number, height: number): Promise<{ dark: number; pink: number }> {
  const point = await page.evaluate((anchor) => window.__world?.anchor(anchor) ?? null, name)
  expect(point, `anchor ${name}`).not.toBeNull()
  const bytes = await page.evaluate(([x, y, w, h]) => window.__world?.pixels(x, y, w, h) ?? [], [point?.[0] ?? 0, point?.[1] ?? 0, width, height] as const)
  let dark = 0
  let pink = 0
  for (let i = 0; i < bytes.length; i += 4) {
    const c: Rgba = [(bytes[i] ?? 0) / 255, (bytes[i + 1] ?? 0) / 255, (bytes[i + 2] ?? 0) / 255, 1]
    if (luma(c) < 0.25) dark += 1
    if (c[0] > 0.45 && c[2] > 0.35 && c[1] < c[0] * 0.6) pink += 1
  }
  const total = Math.max(1, bytes.length / 4)
  return { dark: dark / total, pink: pink / total }
}

test("yard: the yard sign shows pink letters on a dark board once its words load", async ({ page }) => {
  await openYard(page, 'date=2026-11-21&minutes=720')
  // The words arrive after the web font; give them a moment.
  await expect.poll(async () => (await lettering(page, 'yardSign', 24, 8)).pink, { timeout: 5_000 }).toBeGreaterThan(0.03)
  expect((await lettering(page, 'yardSign', 24, 8)).dark).toBeGreaterThan(0.2)
})

test('yard: sky dark at 03:00, bright at 12:00, warm at the horizon at dawn', async ({ page }) => {
  const top = async () => {
    const c = await page.evaluate(() => window.__world?.probe(0.5, 0.03) ?? [0, 0, 0, 0])
    return [c[0], c[1], c[2], c[3]] as const
  }
  await openYard(page, 'date=2026-06-21&minutes=180')
  expect(luma(await top())).toBeLessThan(0.2)
  await openYard(page, 'date=2026-06-21&minutes=720')
  expect(luma(await top())).toBeGreaterThan(0.6)
  const noon = await atAnchor(page, 'skyLow')
  await openYard(page, 'date=2026-12-21&minutes=420')
  const dawn = await atAnchor(page, 'skyLow')
  expect(dawn[0]).toBeGreaterThan(dawn[2])
  expect(dawn[0] - dawn[2]).toBeGreaterThan(noon[0] - noon[2])
})

test('yard: mailbox flag pixel differs when the flag flag is 1 versus 0', async ({ page }) => {
  await openYard(page, 'date=2026-10-20&minutes=720&flags=mailboxFlag')
  const up = await atAnchor(page, 'mailboxFlag')
  await openYard(page, 'date=2026-10-20&minutes=720')
  expect(near(up, await atAnchor(page, 'mailboxFlag'))).toBeGreaterThan(0.1)
})

test('yard: no console errors, no GL errors, ready within 3 s', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  // Timed by the world itself, from the window asking for it to its first
  // frame. The dev server's own page load (Vite compiling the app for four
  // parallel workers) is not the world's cost; production timing is T7.2.
  await page.goto('/__world-lab?scene=yard&card=1')
  await page.waitForFunction(() => window.__world?.ready === true, undefined, { timeout: 15_000 })
  const readyMs = await page.evaluate(() => window.__world?.readyMs ?? -1)
  expect(readyMs).toBeGreaterThan(0)
  expect(readyMs).toBeLessThan(3_000)
  await page.waitForFunction(() => (window.__world?.frames ?? 0) > 10)
  expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
  expect(errors).toEqual([])
})

const photoSettled = (page: Page, state: 'shown' | 'missing') =>
  page.waitForFunction((want) => window.__world?.photo === want, state, { timeout: 10_000 })

test('yard: porch wall shows the photo', async ({ page }) => {
  await openYard(page, 'date=2026-10-20&minutes=720')
  await photoSettled(page, 'shown')
  const withPhoto = await atAnchor(page, 'porchWall')
  await openYard(page, 'date=2026-10-20&minutes=720&texture=missing')
  await photoSettled(page, 'missing')
  const plain = await atAnchor(page, 'porchWall')
  // The photo is not the wall: it differs from the plain wall in the same light.
  expect(near(withPhoto, plain)).toBeGreaterThan(0.1)
})

test('yard: a missing photo leaves a plain warm wall in the window and no console error', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await openYard(page, 'date=2026-10-20&minutes=720&texture=missing')
  await photoSettled(page, 'missing')
  // Where the photo would be, the lit room's own wall: one color, warmer than the siding outside.
  const wall = await atAnchor(page, 'porchWall')
  expect(near(wall, await meanAt(page, 'porchWall', 24, 10))).toBeLessThan(0.08)
  expect(wall[0] - wall[2]).toBeGreaterThan(0.15)
  const siding = await atAnchor(page, 'wallPlain')
  expect(Math.abs(siding[0] - siding[2])).toBeLessThan(0.08)
  expect(errors).toEqual([])
})

test('yard: screenshots for review (not asserted)', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  mkdirSync('e2e/screenshots', { recursive: true })
  const states: [string, string][] = [
    ['autumn-day', 'date=2026-10-20&minutes=720'],
    ['late-autumn-day', 'date=2026-11-21&minutes=720'],
    ['autumn-dusk', 'date=2026-11-21&minutes=1000'],
    ['snow-day', 'date=2027-01-15&minutes=720&weather=snow'],
    ['snow-dusk', 'date=2027-01-15&minutes=1035&weather=snow'],
    ['spring-day', 'date=2027-04-25&minutes=720'],
    ['summer-day', 'date=2027-07-10&minutes=720'],
    ['summer-night', 'date=2027-07-10&minutes=1335&open=after_hours'],
    ['closed-day', 'date=2026-11-21&minutes=720&open=closed'],
  ]
  for (const [name, query] of states) {
    await openYard(page, query)
    await page.waitForTimeout(400)
    await page.locator('[data-world]').screenshot({ path: `e2e/screenshots/yard-${name}-${testInfo.project.name}.png` })
  }
})
