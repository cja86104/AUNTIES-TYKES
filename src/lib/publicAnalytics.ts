/**
 * Web Analytics is for the marketing site only. Fail closed for new routes.
 * The enrollment form is private intake, even though it is in PublicLayout.
 */
const MARKETING_PATHS = new Set(['/', '/contact', '/parent-portal-guide'])

export interface AnalyticsEvent {
  type: 'pageview' | 'event'
  url: string
}

/** Canonical marketing URL; never includes query strings, fragments or credentials. */
export function marketingUrl(value: string, origin: string): string | null {
  try {
    const url = new URL(value, origin)
    if (url.origin !== origin || url.username || url.password) return null
    const path = url.pathname === '/' ? '/' : url.pathname.replace(/\/$/, '')
    return MARKETING_PATHS.has(path) ? origin + path : null
  } catch {
    return null
  }
}

/** Avoid loading analytics from a private visit or sending a sensitive referrer. */
export function mayStartAnalytics(url: string, referrer: string, origin: string): boolean {
  if (marketingUrl(url, origin) === null) return false
  if (!referrer) return true
  try {
    const from = new URL(referrer)
    if (from.username || from.password || from.search || from.hash) return false
    return from.origin === origin ? marketingUrl(referrer, origin) !== null : from.pathname === '/'
  } catch {
    return false
  }
}

/**
 * Vercel calls this immediately before sending. Once a visitor enters any
 * non-marketing route, stop tracking for the rest of that document's lifetime.
 */
export function publicAnalyticsFilter(origin: string, currentUrl: () => string, privateVisited: () => boolean) {
  let stopped = false
  return (event: AnalyticsEvent): AnalyticsEvent | null => {
    if (stopped || privateVisited() || event.type !== 'pageview') return null
    const url = marketingUrl(event.url, origin)
    if (url === null || marketingUrl(currentUrl(), origin) === null) {
      stopped = true
      return null
    }
    return { type: 'pageview', url }
  }
}

/** Default Vercel intake, or the explicit project-specific script path. */
export function analyticsScriptPath(configured: unknown): string | null {
  if (configured === undefined || configured === '') return '/_vercel/insights/script.js'
  return typeof configured === 'string' && /^\/(?:[A-Za-z0-9_-]+\/)+script\.js$/.test(configured)
    ? configured : null
}
