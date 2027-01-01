/**
 * The server side of the Yard's live weather (api/_lib/weather.ts). The
 * observations below are written from the published schema (version 3.8.1), NOT
 * recorded from the service: see the blueprint's §13, Revision 12. Never calls
 * the live service.
 */
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { describe, it } from 'node:test'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { answerWeather, STATION, toReading, UPSTREAM_TIMEOUT_MS } from '../api/_lib/weather.ts'

register('./support/jsToTs.mjs', import.meta.url)
const { default: handler } = await import('../api/weather.ts')

type Phenomenon = { weather: string; intensity?: string | null; modifier?: string | null; inVicinity?: boolean }
const observation = (over: { sky?: string[] | null; now?: Phenomenon[]; wind?: number | null; gust?: number | null; unit?: string; qc?: string; timestamp?: string } = {}): unknown => ({
  type: 'Feature',
  properties: {
    '@type': 'wx:ObservationStation',
    station: `https://api.weather.gov/stations/${STATION}`,
    timestamp: over.timestamp ?? '2026-12-31T13:56:00+00:00',
    rawMessage: 'not for visitors',
    textDescription: 'not for visitors',
    presentWeather: (over.now ?? []).map((p) => ({ intensity: null, modifier: null, rawString: 'x', ...p })),
    windSpeed: { unitCode: over.unit ?? 'wmoUnit:km_h-1', value: over.wind === undefined ? 10 : over.wind, qualityControl: over.qc ?? 'V' },
    windGust: { unitCode: over.unit ?? 'wmoUnit:km_h-1', value: over.gust ?? null, qualityControl: 'Z' },
    cloudLayers: over.sky === null ? null : (over.sky ?? ['CLR']).map((amount) => ({ base: { unitCode: 'wmoUnit:m', value: 900 }, amount })),
  },
})
const read = (over: Parameters<typeof observation>[0]) => {
  const result = toReading(observation(over))
  assert.ok(result !== null)
  return result
}

void describe('toReading', () => {
  void it('a clear sky is clear', () => {
    assert.deepStrictEqual(read({ wind: 0 }), { cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0, observedAt: '2026-12-31T13:56:00.000Z' })
  })

  void it('takes the fullest cloud layer', () => {
    const cover = (...sky: string[]) => read({ sky }).cloud
    assert.ok(cover('FEW') < cover('SCT') && cover('SCT') < cover('BKN') && cover('BKN') < cover('OVC'))
    assert.equal(cover('FEW', 'OVC'), 1)
    assert.equal(cover('VV'), 1)
  })

  void it('orders drizzle, light, plain and heavy rain, under real cloud', () => {
    const amounts = [read({ now: [{ weather: 'drizzle' }] }), read({ now: [{ weather: 'rain', intensity: 'light' }] }), read({ now: [{ weather: 'rain' }] }), read({ now: [{ weather: 'rain', intensity: 'heavy' }] })]
    for (let i = 1; i < amounts.length; i += 1) assert.ok((amounts[i]?.rain ?? 0) > (amounts[i - 1]?.rain ?? 1))
    for (const r of amounts) assert.ok(r.cloud >= 0.8 && r.snow === 0)
  })

  void it('snow falls, but blowing snow does not', () => {
    assert.ok(read({ now: [{ weather: 'snow', intensity: 'heavy' }] }).snow > read({ now: [{ weather: 'snow', intensity: 'light' }] }).snow)
    for (const modifier of ['blowing', 'low_drifting']) assert.equal(read({ now: [{ weather: 'snow', modifier }] }).snow, 0)
  })

  void it('sleet, freezing rain and hail are light rain and light snow together', () => {
    for (const p of [{ weather: 'ice_pellets', intensity: 'heavy' }, { weather: 'rain', modifier: 'freezing' }, { weather: 'hail' }]) {
      const r = read({ now: [p] })
      assert.ok(r.rain > 0 && r.rain < 0.4 && r.snow > 0 && r.snow < 0.4)
    }
  })

  void it('a thunderstorm is the heaviest rain and wind, but a dry or distant one brings no rain', () => {
    const storm = read({ now: [{ weather: 'thunderstorms' }, { weather: 'rain', intensity: 'light' }] })
    assert.equal(storm.rain, 1)
    assert.equal(storm.cloud, 1)
    assert.ok(storm.wind >= 0.7)
    assert.equal(read({ now: [{ weather: 'thunderstorms' }] }).rain, 0)
    assert.equal(read({ now: [{ weather: 'thunderstorms', inVicinity: true }] }).rain, 0)
  })

  void it('rain only nearby is not on her lawn', () => {
    assert.equal(read({ now: [{ weather: 'rain', inVicinity: true }] }).rain, 0)
  })

  void it('fog is thicker than mist, and patches are thinner', () => {
    const fog = read({ now: [{ weather: 'fog' }] }).fog
    assert.ok(fog > read({ now: [{ weather: 'fog', modifier: 'patches' }] }).fog)
    assert.ok(fog > read({ now: [{ weather: 'fog_mist' }] }).fog)
  })

  void it('reads wind in either unit and drops a wind the service rejected', () => {
    assert.ok(Math.abs(read({ wind: 36 }).wind - read({ wind: 10, unit: 'wmoUnit:m_s-1' }).wind) < 1e-9)
    assert.ok(read({ wind: 10, gust: 60 }).wind > read({ wind: 10 }).wind)
    assert.equal(read({ wind: 300 }).wind, 1)
    assert.equal(read({ wind: null }).wind, 0)
    assert.equal(read({ wind: 40, qc: 'X' }).wind, 0)
    assert.equal(read({ wind: 40, unit: 'wmoUnit:furlong' }).wind, 0)
  })

  void it('gives no reading rather than guess', () => {
    for (const bad of [null, {}, 'html', { properties: {} }, observation({ timestamp: 'soon' }), observation({ now: [{ weather: 'frogs' }] }),
      observation({ now: [{ weather: 'unknown' }] }), observation({ sky: ['MOSTLY'] }), observation({ sky: null }), observation({ sky: [] })]) {
      assert.equal(toReading(bad), null)
    }
    // Rain with the cloud sensor out is still rain.
    assert.ok((toReading(observation({ sky: null, now: [{ weather: 'rain' }] }))?.rain ?? 0) > 0)
  })
})

void describe('answerWeather', () => {
  const ok = () => Promise.resolve(new Response(JSON.stringify(observation({ now: [{ weather: 'rain' }] })), { status: 200 }))

  void it('asks one fixed station, says who is asking, and passes nothing about the visitor', async () => {
    const asked: { url: string; headers: Headers }[] = []
    const answer = await answerWeather('GET', 'owner@example.com', (url, init) => {
      asked.push({ url: url instanceof Request ? url.url : url.toString(), headers: new Headers(init?.headers) })
      return ok()
    })
    assert.equal(asked.length, 1)
    assert.equal(asked[0]?.url, `https://api.weather.gov/stations/${STATION}/observations/latest`)
    assert.equal(asked[0]?.headers.get('user-agent'), '(auntiestykes.com, owner@example.com)')
    assert.deepStrictEqual([...(asked[0]?.headers.keys() ?? [])].sort(), ['accept', 'user-agent'])
    assert.equal(answer.status, 200)
    assert.match(answer.cacheControl, /s-maxage=600/)
    assert.match(answer.cacheControl, /stale-while-revalidate=/)
    assert.deepStrictEqual(Object.keys(answer.body.reading ?? {}).sort(), ['cloud', 'fog', 'observedAt', 'rain', 'snow', 'wind'])
    assert.ok(!JSON.stringify(answer).includes('not for visitors'))
  })

  void it('answers "no reading", kept only briefly, whatever goes wrong', async () => {
    const failures: (typeof fetch)[] = [
      () => Promise.reject(new Error('secret detail')),
      () => Promise.resolve(new Response('busy', { status: 503 })),
      () => Promise.resolve(new Response('<html>', { status: 200 })),
      () => Promise.resolve(new Response('{}', { status: 200 })),
    ]
    for (const fail of failures) {
      const answer = await answerWeather('GET', 'owner@example.com', fail)
      assert.deepStrictEqual(answer.body, { reading: null })
      assert.equal(answer.status, 200)
      assert.match(answer.cacheControl, /s-maxage=60\b/)
    }
  })

  void it('gives up on a slow service', async () => {
    assert.ok(UPSTREAM_TIMEOUT_MS <= 5000)
    const hung: typeof fetch = (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    })
    // Keeps the test's event loop alive while only the timeout is pending.
    const alive = setTimeout(() => undefined, 1000)
    assert.deepStrictEqual((await answerWeather('GET', 'owner@example.com', hung, 20)).body, { reading: null })
    clearTimeout(alive)
  })

  void it('does not ask at all without a contact, or for anything but a GET', async () => {
    let asked = 0
    const count = () => { asked += 1; return ok() }
    assert.deepStrictEqual((await answerWeather('GET', undefined, count)).body, { reading: null })
    assert.deepStrictEqual((await answerWeather('GET', 'x\r\nX-Evil: 1', count)).body, { reading: null })
    assert.equal((await answerWeather('POST', 'owner@example.com', count)).status, 405)
    assert.equal(asked, 0)
  })
})

void describe('GET /api/weather', () => {
  function call(method: string, url: string): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
    const out = { status: 0, headers: {} as Record<string, string>, body: undefined as unknown }
    const res = {
      setHeader: (name: string, value: string) => { out.headers[name.toLowerCase()] = value },
      status: (code: number) => { out.status = code; return res },
      json: (body: unknown) => { out.body = body },
    }
    return handler({ method, url } as VercelRequest, res as unknown as VercelResponse).then(() => out)
  }

  void it('with no contact set, answers "no reading" without asking anyone', async () => {
    delete process.env['WEATHER_CONTACT']
    const answer = await call('GET', '/api/weather')
    assert.deepStrictEqual([answer.status, answer.body], [200, { reading: null }])
    assert.match(answer.headers['cache-control'] ?? '', /s-maxage=60\b/)
  })

  void it('turns away a query string, which would sidestep the shared answer, and anything but a GET', async () => {
    const answer = await call('GET', '/api/weather?x=1')
    assert.deepStrictEqual([answer.status, answer.headers['cache-control']], [400, 'no-store'])
    assert.equal((await call('POST', '/api/weather')).status, 405)
  })
})
