/**
 * Live weather over the Yard (blueprint §06A). The answers are given here; the real service is never
 * called. Run with `npm run test:e2e -- e2e/weather.spec.ts`.
 */
import { expect, test, type Page } from '@playwright/test'
import './labHook.ts'

const LAB = '/__world-lab?walk=1&date=2026-07-15&minutes=794'

async function ready(page: Page, url: string) {
  await page.goto(url)
  await page.waitForFunction(() => window.__world?.ready === true && window.__world.frames > 3, undefined, { timeout: 30_000 })
}

/** Mean brightness, 0 to 1, of a patch of open sky at the start of the walk. */
async function sky(page: Page): Promise<number> {
  const bytes = await page.evaluate(() => window.__world?.pixels(0.12, 0.12, 24, 24) ?? [])
  let sum = 0
  for (let i = 0; i < bytes.length; i += 4) sum += (bytes[i] ?? 0) + (bytes[i + 1] ?? 0) + (bytes[i + 2] ?? 0)
  return sum / Math.max(1, bytes.length / 4) / 765
}

const storm = () => JSON.stringify({ reading: { cloud: 1, rain: 1, snow: 0, fog: 0, wind: 0.8, observedAt: new Date().toISOString() } })

test('weather: every state draws on one context without GL or script errors', async ({ page }) => {
  // Ten full-screen worlds in a row are slow without a real graphics card.
  test.setTimeout(240_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  for (const state of ['none', 'clear', 'cloudy', 'overcast', 'drizzle', 'rain', 'storm', 'snow', 'mixed', 'fog']) {
    await ready(page, `${LAB}&weather=${state}`)
    expect(await page.evaluate(() => window.__world?.glError()), state).toBe(0)
    expect(await page.evaluate(() => window.__world?.contexts), state).toBe(1)
  }
  expect(errors).toEqual([])
})

test('weather: a live storm is asked for after the first frame, then darkens the sky', async ({ page }) => {
  test.setTimeout(90_000)
  const askedWhen: (boolean | undefined)[] = []
  await page.route('**/api/weather', async (route) => {
    askedWhen.push(await page.evaluate(() => window.__world?.ready))
    await route.fulfill({ status: 200, contentType: 'application/json', body: storm() })
  })
  await ready(page, `${LAB}&weather=none`)
  const before = await sky(page)
  await ready(page, `${LAB}&weather=live`)
  await expect.poll(() => sky(page), { timeout: 40_000 }).toBeLessThan(before - 0.12)
  expect(askedWhen).toEqual([true])
  expect(await page.evaluate(() => window.__world?.glError())).toBe(0)
})

for (const [name, answer] of [
  ['refused', { status: 500, body: 'no' }],
  ['malformed', { status: 200, contentType: 'application/json', body: '{"reading":{"cloud":1,"rain":7}}' }],
  ['old', { status: 200, contentType: 'application/json', body: storm().replace(/"20[^"]+"/, '"2026-01-01T00:00:00Z"') }],
] as const) {
  test(`weather: a ${name} answer leaves the calendar yard, with nothing said`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.route('**/api/weather', (route) => route.fulfill(answer))
    await ready(page, `${LAB}&weather=none`)
    const before = await sky(page)
    const answered = page.waitForResponse('**/api/weather')
    await ready(page, `${LAB}&weather=live`)
    await answered
    await page.waitForTimeout(9000)
    expect(Math.abs((await sky(page)) - before)).toBeLessThan(0.01)
    await expect(page.locator('main')).not.toContainText(/weather/i)
  })
}

test('weather: the door still opens on one click in a storm that never answers', async ({ page }) => {
  test.setTimeout(90_000)
  await page.route('**/api/weather', () => undefined)
  await ready(page, `${LAB}&weather=live`)
  await page.evaluate(() => {
    const stage = document.querySelector('main > section')
    if (stage instanceof HTMLElement) window.scrollTo({ top: stage.offsetHeight - window.innerHeight, behavior: 'instant' })
  })
  await page.waitForFunction(() => (document.querySelector('[data-world] a[href="/login"]')?.getBoundingClientRect().height ?? 0) > 300, undefined, { timeout: 20_000 })
  await page.locator('[data-world] a[href="/login"]').click()
  await expect(page).toHaveURL(/\/login$/)
})

test('weather: the landing asks once, after its first frame, and sends nothing about the visitor', async ({ page }) => {
  test.setTimeout(60_000)
  const asked: { url: string; status: string | null; cookie: string | undefined }[] = []
  await page.route('**/api/weather', async (route) => {
    asked.push({
      url: new URL(route.request().url()).search,
      status: await page.evaluate(() => document.querySelector('[data-world]')?.getAttribute('data-world-status') ?? null),
      cookie: route.request().headers()['cookie'],
    })
    await route.fulfill({ status: 200, contentType: 'application/json', body: storm() })
  })
  await page.goto('/')
  await expect(page.locator('[data-world-status="ready"]')).toHaveCount(1, { timeout: 30_000 })
  await expect.poll(() => asked.length, { timeout: 10_000 }).toBe(1)
  expect(asked).toEqual([{ url: '', status: 'ready', cookie: undefined }])
  await page.waitForTimeout(1500)
  expect(asked.length).toBe(1)
})

test('weather: the plain landing never asks', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/')) asked.push(request.url())
  })
  await page.goto('/?world=0')
  await expect(page.locator('main img').first()).toBeVisible()
  await page.waitForTimeout(1500)
  expect(asked).toEqual([])
})
