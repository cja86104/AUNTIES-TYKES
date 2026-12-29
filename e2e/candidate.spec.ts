/**
 * The entrance modelled in Blender (blueprint Phase 1), in the development
 * lab only: on the landing's real walk it draws without errors, its door opens
 * and leads to the login, and an export that cannot be read is reported
 * instead of drawn. Run with `npm run test:e2e -- e2e/candidate.spec.ts`.
 */
import { expect, test, type Page } from '@playwright/test'
import './labHook.ts'

const WALK = '/__world-lab?walk=1&candidate=1&date=2026-07-15&minutes=720'

async function openWalk(page: Page) {
  await page.goto(WALK)
  await page.waitForFunction(() => window.__world?.ready === true && window.__world.frames > 3, undefined, { timeout: 15_000 })
}

/** Scrolls to the end of the walk and waits for the door to fill its place on screen. */
async function toTheDoor(page: Page) {
  await page.evaluate(() => {
    const stage = document.querySelector('main > section')
    if (stage instanceof HTMLElement) window.scrollTo({ top: stage.offsetHeight - window.innerHeight, behavior: 'instant' })
  })
  const door = page.locator('[data-world] a[href="/login"]')
  await expect.poll(async () => (await door.boundingBox())?.height ?? 0, { timeout: 10_000 }).toBeGreaterThan(300)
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

test('candidate: without candidate=1 the export is never fetched', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  await page.goto('/__world-lab?walk=1&date=2026-07-15&minutes=720')
  await page.waitForFunction(() => window.__world?.ready === true, undefined, { timeout: 15_000 })
  expect(asked.filter((url) => url.includes('entrance.bin'))).toEqual([])
})
