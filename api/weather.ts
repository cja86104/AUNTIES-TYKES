import type { VercelRequest, VercelResponse } from '@vercel/node'
import { answerWeather } from './_lib/weather.js'

/**
 * The live weather over the landing's Yard: five amounts and a time, or no
 * reading (api/_lib/weather.ts). Public, read-only, and about one fixed
 * weather station; it looks at nothing in the request but its method.
 *
 * Answers are kept at the edge for 10 minutes, so visitors share one question
 * to the weather service. A query string would sidestep that shared copy, and
 * the site never sends one, so a request that has one is turned away.
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.url?.includes('?') === true) {
    res.setHeader('Cache-Control', 'no-store')
    res.status(400).json({ reading: null })
    return
  }
  const { status, cacheControl, body } = await answerWeather(req.method, process.env.WEATHER_CONTACT)
  res.setHeader('Cache-Control', cacheControl)
  res.status(status).json(body)
}
