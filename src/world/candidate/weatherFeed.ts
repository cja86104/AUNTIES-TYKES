/**
 * Asks the site's own server for the weather (blueprint §06A). CANDIDATE ONLY.
 *
 * Start it after the first frame is drawn, never before. It asks at once,
 * then every 10 minutes while the page is visible and on return to it. It
 * sends nothing about the visitor. Whatever goes wrong is simply no reading.
 */
import { readingFrom, type WeatherModel } from '../weather.ts'

export const ASK_EVERY_MS = 10 * 60_000
/** Coming back to the tab sooner than this is no reason to ask again. */
const RETURN_AFTER_MS = 60_000
const GIVE_UP_MS = 10_000

/** The parts of the page the feed uses, so it can be tested without one. */
export interface FeedPage {
  ask: (url: string, init: { credentials: 'omit'; signal: AbortSignal }) => Promise<Response>
  doc: { readonly hidden: boolean; addEventListener(name: 'visibilitychange', on: () => void): void; removeEventListener(name: 'visibilitychange', on: () => void): void }
  wall: () => number
  /** Repeats `fn`; returns what stops it. */
  every: (fn: () => void, ms: number) => () => void
}

/** Returns what stops it: call it when the visitor leaves the yard. */
export function startWeatherFeed(model: WeatherModel, page: FeedPage): () => void {
  let asking: AbortController | null = null
  let askedAt = -Infinity

  const ask = async (): Promise<void> => {
    if (asking !== null || page.doc.hidden) return
    const mine = new AbortController()
    asking = mine
    askedAt = page.wall()
    const giveUp = setTimeout(() => mine.abort(), GIVE_UP_MS)
    let body: unknown = null
    try {
      const response = await page.ask('/api/weather', { credentials: 'omit', signal: mine.signal })
      if (response.ok) body = await response.json()
    } catch {
      // Offline, slow or unreadable: no reading.
    }
    clearTimeout(giveUp)
    if (asking !== mine) return
    asking = null
    model.report(typeof body === 'object' && body !== null && 'reading' in body ? readingFrom(body.reading) : null, page.wall())
  }
  const onVisible = (): void => {
    if (!page.doc.hidden && page.wall() - askedAt >= RETURN_AFTER_MS) void ask()
  }

  const stopRepeating = page.every(() => void ask(), ASK_EVERY_MS)
  page.doc.addEventListener('visibilitychange', onVisible)
  void ask()
  return () => {
    stopRepeating()
    page.doc.removeEventListener('visibilitychange', onVisible)
    asking?.abort()
    asking = null
  }
}
