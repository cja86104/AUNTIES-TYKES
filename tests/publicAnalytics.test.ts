import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyticsScriptPath, marketingUrl, mayStartAnalytics, publicAnalyticsFilter } from '../src/lib/publicAnalytics.ts'

const origin = 'https://example.test'

void test('only canonical marketing page URLs are eligible', () => {
  for (const path of ['/', '/contact', '/parent-portal-guide']) {
    assert.equal(marketingUrl(`${origin}${path}?world=1#section`, origin), `${origin}${path}`)
  }
  assert.equal(marketingUrl('/contact/', origin), `${origin}/contact`)
  for (const path of ['/enroll', '/login', '/parent/dashboard', '/admin/children/123', '/unknown', 'https://other.test/']) {
    assert.equal(marketingUrl(path, origin), null)
  }
})

void test('direct private visits and sensitive referrers do not start analytics', () => {
  assert.equal(mayStartAnalytics(`${origin}/contact`, '', origin), true)
  assert.equal(mayStartAnalytics(origin, 'https://search.example/', origin), true)
  assert.equal(mayStartAnalytics(`${origin}/enroll`, '', origin), false)
  assert.equal(mayStartAnalytics(origin, `${origin}/parent/dashboard`, origin), false)
  assert.equal(mayStartAnalytics(origin, `${origin}/?token=secret`, origin), false)
  assert.equal(mayStartAnalytics(origin, 'https://search.example/query', origin), false)
})

void test('filters custom events and stops pageviews after a private route', () => {
  let current = `${origin}/?world=1`
  const filter = publicAnalyticsFilter(origin, () => current, () => false)
  assert.deepEqual(filter({ type: 'pageview', url: current }), { type: 'pageview', url: `${origin}/` })
  assert.equal(filter({ type: 'event', url: current }), null)
  current = `${origin}/login`
  assert.equal(filter({ type: 'pageview', url: current }), null)
  current = `${origin}/contact`
  assert.equal(filter({ type: 'pageview', url: current }), null)
})

void test('late events and visits observed before the script loads are blocked', () => {
  const filter = publicAnalyticsFilter(origin, () => `${origin}/enroll`, () => false)
  assert.equal(filter({ type: 'pageview', url: origin }), null)
  const afterPrivate = publicAnalyticsFilter(origin, () => origin, () => true)
  assert.equal(afterPrivate({ type: 'pageview', url: origin }), null)
})

void test('script path accepts only a same-origin Vercel script pathname', () => {
  assert.equal(analyticsScriptPath(undefined), '/_vercel/insights/script.js')
  assert.equal(analyticsScriptPath('/project-path/script.js'), '/project-path/script.js')
  for (const path of ['https://other.test/script.js', '//other.test/script.js', '/project/../script.js', '/project/script.js?x=1', '/project\\script.js', 1]) {
    assert.equal(analyticsScriptPath(path), null)
  }
})
