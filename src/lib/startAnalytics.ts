import { analyticsScriptPath, marketingUrl, mayStartAnalytics, publicAnalyticsFilter, type AnalyticsEvent } from './publicAnalytics'

type BeforeSend = (event: AnalyticsEvent) => AnalyticsEvent | null

let privateVisited = false

export function noteAnalyticsRoute(pathname: string): void {
  if (marketingUrl(pathname, window.location.origin) === null) privateVisited = true
}

declare global {
  interface Window {
    va?: (command: 'beforeSend', filter: BeforeSend) => void
    vaq?: ['beforeSend', BeforeSend][]
  }
}

/** Official Vercel HTML integration, loaded only on a production marketing visit. */
export function startAnalytics(): void {
  if (window.location.protocol !== 'https:') return
  const { href, origin } = window.location
  if (!mayStartAnalytics(href, document.referrer, origin)) return

  const path = analyticsScriptPath(import.meta.env.VITE_VERCEL_ANALYTICS_SCRIPT_PATH)
  if (path === null || document.getElementById('tykes-web-analytics')) return
  window.va ??= (command, filter) => {
    (window.vaq ??= []).push([command, filter])
  }
  // Register before loading: even the first automatic view is filtered.
  window.va('beforeSend', publicAnalyticsFilter(origin, () => window.location.href, () => privateVisited))

  const script = document.createElement('script')
  script.id = 'tykes-web-analytics'
  script.src = path
  script.async = true
  script.referrerPolicy = 'origin'
  document.head.appendChild(script)
}
