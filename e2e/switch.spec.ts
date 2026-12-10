/**
 * The world switch and the "Plain view" toggle (Tykes World T3.4).
 * Run with `npm run test:e2e -- e2e/switch.spec.ts`.
 */
import { expect, test, type Page } from '@playwright/test'

const toggle = (page: Page) => page.getByRole('button', { name: 'Plain view' })

test('switch: ?world=1 shows the world and the toggle; the toggle turns it off without a reload', async ({ page }) => {
  await page.goto('/?world=1')
  await expect(page.locator('[data-world-status="ready"]')).toHaveCount(1, { timeout: 15_000 })
  await expect(page.locator('canvas')).toHaveCount(1)
  await page.evaluate(() => {
    ;(window as unknown as { __sameDocument: boolean }).__sameDocument = true
  })
  await toggle(page).click()
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true)
  expect(await page.evaluate(() => window.sessionStorage.getItem('tykes:world'))).toBe('0')
  await expect(page).not.toHaveURL(/world=/)
})

test('switch: ?world=0 shows no world', async ({ page }) => {
  await page.goto('/?world=0')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('switch: new visits start in the yard and remember the original landing until switched back', async ({ page }) => {
  await page.goto('/')
  const yard = page.locator('[data-world-status="ready"]')
  await expect(yard).toHaveCount(1, { timeout: 15_000 })
  await toggle(page).click()
  await page.reload()
  await expect(page.locator('main').getByRole('link', { name: 'Parent login' })).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show the yard' }).click()
  await expect(yard).toHaveCount(1, { timeout: 15_000 })
})

test('switch: reduced motion keeps the world off even with ?world=1', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?world=1')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(toggle(page)).toHaveCount(0)
})

test('switch: without WebGL2, ?world=1 shows no world and no console error', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'WebGL2RenderingContext')
    type GetContext = (this: HTMLCanvasElement, kind: string, options?: unknown) => RenderingContext | null
    const original = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')?.value as GetContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      writable: true,
      value: function (this: HTMLCanvasElement, kind: string, options?: unknown) {
        return kind === 'webgl2' ? null : original.call(this, kind, options)
      },
    })
  })
  await page.goto('/?world=1')
  await page.waitForLoadState('networkidle')
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('switch: with the world off, the world code is never downloaded', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (request) => requested.push(request.url()))
  await page.goto('/?world=0')
  await page.waitForLoadState('networkidle')
  expect(requested.filter((url) => /WorldHost|LandingWorld/.test(url))).toEqual([])
})
