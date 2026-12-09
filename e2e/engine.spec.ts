/**
 * The engine gate (Tykes World T2.5), against the dev-only lab and its
 * calibration scene. Run with `npm run test:e2e -- e2e/engine.spec.ts`.
 */
import { expect, test, type Page } from '@playwright/test'
import './labHook.ts'

const luma = ([r, g, b]: readonly number[]) => 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)

/** Collects console errors and uncaught page errors for the whole test. */
function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

async function openLab(page: Page, query: string) {
  await page.goto(`/__world-lab?calibration=1&${query}`)
  await page.waitForFunction(() => window.__world?.ready === true, undefined, { timeout: 15_000 })
}

const probe = (page: Page, nx: number, ny: number) => page.evaluate(([x, y]) => window.__world?.probe(x, y) ?? [0, 0, 0, 0], [nx, ny] as const)

async function probeAnchor(page: Page, name: string) {
  const at = await page.evaluate((anchor) => window.__world?.anchor(anchor) ?? null, name)
  expect(at, `anchor ${name}`).not.toBeNull()
  return probe(page, at?.[0] ?? 0, at?.[1] ?? 0)
}

test('engine: one canvas, ready, no console errors, no GL errors', async ({ page }) => {
  const errors = watchErrors(page)
  await openLab(page, 'scene=yard&layout=window&date=2026-11-21&minutes=720')
  await expect(page.locator('canvas')).toHaveCount(1)
  await page.waitForFunction(() => (window.__world?.frames ?? 0) > 10)
  expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
  expect(errors).toEqual([])
})

test('engine: noon sky pixel is bright, 03:00 sky pixel is dark', async ({ page }) => {
  await openLab(page, 'scene=yard&layout=window&date=2026-06-21&minutes=720')
  expect(luma(await probe(page, 0.5, 0.03))).toBeGreaterThan(0.6)
  await openLab(page, 'scene=yard&layout=window&date=2026-06-21&minutes=180')
  expect(luma(await probe(page, 0.5, 0.03))).toBeLessThan(0.2)
})

test('engine: canopy region differs between 2026-10-20 and 2026-12-15 (bare)', async ({ page }) => {
  await openLab(page, 'scene=yard&layout=window&date=2026-10-20&minutes=720')
  const full = await probeAnchor(page, 'canopy')
  await openLab(page, 'scene=yard&layout=window&date=2026-12-15&minutes=720')
  const bare = await probeAnchor(page, 'canopy')
  const difference = Math.abs(full[0] - bare[0]) + Math.abs(full[1] - bare[1]) + Math.abs(full[2] - bare[2])
  expect(difference).toBeGreaterThan(0.15)
})

test('engine: roof near-white on 2027-01-15, not on 2026-10-20', async ({ page }) => {
  const nearWhite = ([r, g, b]: readonly number[]) => Math.min(r ?? 0, g ?? 0, b ?? 0) > 0.7 && Math.max(r ?? 0, g ?? 0, b ?? 0) - Math.min(r ?? 0, g ?? 0, b ?? 0) < 0.2
  await openLab(page, 'scene=yard&layout=window&date=2027-01-15&minutes=720')
  expect(nearWhite(await probeAnchor(page, 'roof'))).toBe(true)
  await openLab(page, 'scene=yard&layout=window&date=2026-10-20&minutes=720')
  expect(nearWhite(await probeAnchor(page, 'roof'))).toBe(false)
})

test('engine: navigating between two lab pages keeps contexts at 1', async ({ page }) => {
  await openLab(page, 'scene=yard&layout=window&page=1')
  await page.getByRole('link', { name: 'Next lab page' }).click()
  await expect(page).toHaveURL(/page=2/)
  await page.waitForFunction(() => window.__world?.ready === true)
  expect(await page.evaluate(() => window.__world?.contexts)).toBe(1)
  await expect(page.locator('canvas')).toHaveCount(1)
})

test('engine: lose then restore context keeps drawing', async ({ page }) => {
  const errors = watchErrors(page)
  await openLab(page, 'scene=yard&layout=window')
  await page.evaluate(() => window.__world?.loseContext())
  await page.waitForFunction(() => window.__world?.status === 'loading')
  await page.evaluate(() => window.__world?.restoreContext())
  const before = await page.evaluate(() => window.__world?.frames ?? 0)
  await page.waitForFunction((count) => window.__world?.ready === true && (window.__world.frames ?? 0) > count + 5, before)
  expect(await page.evaluate(() => window.__world?.contexts)).toBe(1)
  expect(errors).toEqual([])
})

test('engine: two failed restores show the fallback and no console error', async ({ page }) => {
  const errors = watchErrors(page)
  await openLab(page, 'scene=yard&layout=window')
  await page.evaluate(() => window.__world?.loseContext())
  // No restore: after the wait the host starts again on a fresh canvas.
  await page.waitForFunction(() => window.__world?.status === 'loading')
  await page.waitForFunction(() => window.__world?.ready === true, undefined, { timeout: 10_000 })
  await page.evaluate(() => window.__world?.loseContext())
  await expect(page.locator('[data-world-status="failed"]')).toHaveCount(1, { timeout: 10_000 })
  await expect(page.getByTestId('world-fallback')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('engine: pausing offscreen stops frames', async ({ page }) => {
  await openLab(page, 'scene=yard&layout=window')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(500)
  const first = await page.evaluate(() => window.__world?.frames ?? 0)
  await page.waitForTimeout(800)
  expect(await page.evaluate(() => window.__world?.frames ?? 0)).toBe(first)
})

test('engine: reduced motion and missing WebGL2 show the fallback with no canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/__world-lab?calibration=1&scene=yard&layout=window')
  await expect(page.getByTestId('world-fallback')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    // A browser without WebGL2: every other context still works.
    type GetContext = (this: HTMLCanvasElement, kind: string, options?: unknown) => RenderingContext | null
    const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')
    const original = descriptor?.value as GetContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      writable: true,
      value: function (this: HTMLCanvasElement, kind: string, options?: unknown) {
        return kind === 'webgl2' ? null : original.call(this, kind, options)
      },
    })
  })
  await page.goto('/__world-lab?calibration=1&scene=yard&layout=window')
  await expect(page.getByTestId('world-fallback')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
})
