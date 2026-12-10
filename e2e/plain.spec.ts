/**
 * The landing with the world off must be exactly today's landing (Tykes World
 * T0.2, spec §2). The row-zero snapshot of `main` is written only when asked:
 *
 *   bash:        UPDATE_SNAPSHOTS=1 npm run test:e2e -- e2e/plain.spec.ts
 *   PowerShell:  $env:UPDATE_SNAPSHOTS='1'; npm run test:e2e -- e2e/plain.spec.ts; Remove-Item Env:UPDATE_SNAPSHOTS
 *
 * and is compared byte for byte on every other run.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test('landing, world off: headline, paragraph, buttons and note are present', async ({ page }) => {
  await page.goto('/?world=0')
  // Scoped to the page body: the header also has a "Parent Login" button and
  // the footer a "Get in touch" link, and those are not what this test is about.
  const main = page.getByRole('main')
  await expect(main.locator('h1')).toHaveText("Welcome to your Auntie's Tykes portal.")
  await expect(page.getByText("This is your Family's spot to check in anytime")).toBeVisible()
  await expect(main.getByRole('link', { name: 'Parent login', exact: true })).toHaveAttribute('href', '/login')
  await expect(main.getByRole('link', { name: 'Get in touch', exact: true })).toHaveAttribute('href', '/contact')
  await expect(page.getByAltText(/A classroom wall at Auntie's Tykes/)).toHaveAttribute('src', '/hero-rainbow-wall.jpg')
  await expect(page.getByText('Every family who walks through this door becomes part of mine')).toBeAttached()
  const note = page.getByText('— AUNTIE')
  await note.scrollIntoViewIfNeeded()
  await expect(note).toBeVisible()
})

test('landing, world off: no canvas and no WorldHost chunk requested', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (request) => requested.push(request.url()))
  await page.goto('/?world=0')
  await page.waitForLoadState('networkidle')
  expect(await page.locator('canvas').count()).toBe(0)
  expect(requested.filter((url) => /WorldHost/.test(url))).toEqual([])
})

test('landing, world off: main markup matches row zero', async ({ page }, testInfo) => {
  await page.goto('/?world=0')
  await page.waitForLoadState('networkidle')
  // Let the hero's entrance animations finish so their inline styles settle.
  await page.waitForTimeout(1500)
  const html = await page.locator('main').innerHTML()
  const file = `e2e/snapshots/home-plain.${testInfo.project.name}.html`
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    writeFileSync(file, html)
    return
  }
  expect(existsSync(file), `${file} is missing: run once with UPDATE_SNAPSHOTS=1 to capture row zero`).toBe(true)
  expect(html).toBe(readFileSync(file, 'utf8'))
})
