/**
 * What live weather does to the Yard's sky, fog and falling things (blueprint
 * §06A), and when the page asks for it. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LAB_WEATHER, breezeFor, falling, fogFor, weatherScene, weatherSky } from '../src/world/weatherLook.ts'
import { ASK_EVERY_MS, startWeatherFeed } from '../src/world/weatherFeed.ts'
import { PARTICLE_BUDGET, particleCounts } from '../src/world/particles.ts'
import { packRenderState } from '../src/world/renderState.ts'
import { seasonOn } from '../src/world/season.ts'
import { skyAt } from '../src/world/sky.ts'
import type { RenderState, Tier } from '../src/world/types.ts'
import { NO_WEATHER, createWeather, type Shown, type Weather } from '../src/world/weather.ts'

const show = (weather: Partial<Weather>): Shown => {
  const model = createWeather()
  model.hold({ cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0, ...weather })
  return model.at(0)
}
const at = (date: string, minutes: number) => {
  const season = seasonOn(date)
  const sky = skyAt({ date, minutes, weekday: 3 }, season, 'open')
  return { season, sky, counts: (tier: Tier) => particleCounts(season, sky, tier) }
}
const TIERS: Tier[] = ['low', 'mid', 'high']
const MOMENTS = [['2026-01-15', 720], ['2026-04-25', 600], ['2026-07-15', 720], ['2026-07-15', 1290], ['2026-10-15', 960], ['2026-12-10', 1020]] as const

void describe('with no weather', () => {
  void it('the sky, the fog, the breeze and everything falling are exactly the calendar yard', () => {
    for (const [date, minutes] of MOMENTS) {
      const { sky, counts } = at(date, minutes)
      assert.deepStrictEqual(weatherSky(sky, NO_WEATHER), sky)
      for (const tier of TIERS) assert.deepStrictEqual(falling(counts(tier), NO_WEATHER, tier, 1), { seasonal: counts(tier), rain: 0, snow: 0 })
    }
    assert.deepStrictEqual(fogFor([30, 85], NO_WEATHER), [30, 85])
    assert.equal(breezeFor(NO_WEATHER), 1)
  })
})

void describe('weatherSky', () => {
  void it('never touches the sun, its strength or the windows: the porch light reads them', () => {
    const { sky } = at('2026-07-15', 780)
    for (const weather of Object.values(LAB_WEATHER)) {
      const next = weatherSky(sky, show(weather))
      assert.equal(next.sunIntensity, sky.sunIntensity)
      assert.equal(next.windowGlow, sky.windowGlow)
      assert.deepStrictEqual(next.sunDir, sky.sunDir)
    }
  })

  void it('cloud hides the stars and grays the sky, and keeps every value in range', () => {
    const night = at('2026-07-15', 1380).sky
    assert.ok(night.stars > 0.9)
    assert.ok(weatherSky(night, show({ cloud: 1 })).stars < 0.02)
    const noon = at('2026-07-15', 780).sky
    const spread = (c: readonly number[]) => Math.max(...c) - Math.min(...c)
    assert.ok(spread(weatherSky(noon, show({ cloud: 1 })).top) < spread(noon.top) * 0.5)
    for (const [date, minutes] of MOMENTS) for (const weather of Object.values(LAB_WEATHER)) {
      const next = weatherSky(at(date, minutes).sky, show(weather))
      for (const value of [...next.top, ...next.horizon, ...next.fog, next.stars, next.ambientIntensity]) assert.ok(value >= 0 && value <= 1, String(value))
      assert.ok(next.ambientIntensity >= 0.36, 'never a black yard')
    }
  })
})

void describe('weather-driven snow cover', () => {
  void it('uses the same live snow amount in the scene and shadow uniform, independent of date', () => {
    for (const date of ['2027-01-02', '2027-07-15']) {
      const { season, sky } = at(date, 720)
      const calendar: RenderState = { season, sky, open: 'open', flags: {} }
      for (const w of [NO_WEATHER, show({}), show({ rain: 0.8 }), show({ snow: 0.65 }), show({ snow: 0.28, rain: 0.28 })]) {
        const state = weatherScene(calendar, w)
        assert.deepStrictEqual(state.season, { ...season, snow: w.snow })
        assert.equal(packRenderState(state)[25], Math.fround(w.snow))
        assert.equal(state.sky.sunIntensity, sky.sunIntensity)
      }
      assert.equal(calendar.season.snow, 0)
    }
  })

  void it('eases snow cover in and clears it after snowfall ends or the reading expires', () => {
    const { season, sky } = at('2027-01-02', 720)
    const calendar: RenderState = { season, sky, open: 'open', flags: {} }
    const model = createWeather()
    const t = Date.parse('2027-01-02T17:00:00Z')
    const snow = { ...LAB_WEATHER.snow, observedAt: new Date(t).toISOString() }
    const cover = (ms: number) => weatherScene(calendar, model.at(ms)).season.snow
    model.report(snow, t)
    assert.equal(cover(t), 0)
    assert.ok(cover(t + 4000) > 0 && cover(t + 4000) < snow.snow)
    assert.equal(cover(t + 8000), snow.snow)
    model.report({ ...LAB_WEATHER.clear, observedAt: new Date(t + 8000).toISOString() }, t + 8000)
    assert.equal(cover(t + 68000), 0)
    model.report(snow, t + 68000)
    assert.equal(cover(t + 128000), snow.snow)
    assert.equal(cover(t + 91 * 60000), 0)
  })
})

void describe('fogFor', () => {
  void it('softens the hills and tall trees first and keeps the house from the street, the door and signs at the step', () => {
    const [near, far] = fogFor([30, 85], show({ cloud: 1, fog: 1 }))
    const share = (distance: number) => Math.max(0, Math.min(1, (distance - near) / (far - near)))
    assert.equal(share(2.7), 0)
    assert.ok(share(18) < 0.45, `house ${share(18)}`)
    assert.ok(share(45) > 0.9, `hills ${share(45)}`)
  })
})

void describe('falling', () => {
  void it('never goes over the budget, or the governor share of it', () => {
    for (const [date, minutes] of MOMENTS) for (const tier of TIERS) for (const scale of [1, 0.5, 0.25]) for (const weather of Object.values(LAB_WEATHER)) {
      const counts = at(date, minutes).counts(tier)
      const scaled = Object.fromEntries(Object.entries(counts).map(([kind, n]) => [kind, Math.floor(n * scale)])) as typeof counts
      const { seasonal, rain, snow } = falling(scaled, show(weather), tier, scale)
      const total = Object.values(seasonal).reduce((a, b) => a + b, 0) + rain + snow
      assert.ok(total <= PARTICLE_BUDGET[tier] * scale, `${total}`)
      for (const n of [rain, snow, ...Object.values(seasonal)]) assert.ok(Number.isInteger(n) && n >= 0)
    }
  })

  void it('in winter, flakes fall only when the live weather shows snow, never from the calendar', () => {
    const counts = at('2026-01-15', 720).counts('high')
    assert.equal(counts.snow, 0)
    assert.equal(falling(counts, NO_WEATHER, 'high', 1).snow, 0)
    const clear = falling(counts, show({}), 'high', 1)
    assert.equal(clear.seasonal.snow + clear.snow, 0)
    assert.ok(falling(counts, show({ cloud: 1, snow: 0.65 }), 'high', 1).snow > 0)
  })

  void it('it can snow outside the winter', () => {
    assert.ok(falling(at('2026-10-15', 720).counts('high'), show({ cloud: 1, snow: 0.3 }), 'high', 1).snow > 0)
  })

  void it('rain clears petals, motes and fireflies but autumn leaves keep falling', () => {
    const wet = show({ cloud: 1, rain: 0.65 })
    assert.equal(falling(at('2026-04-25', 600).counts('high'), wet, 'high', 1).seasonal.petal, 0)
    assert.equal(falling(at('2026-07-15', 1290).counts('high'), wet, 'high', 1).seasonal.firefly, 0)
    assert.equal(falling(at('2026-07-15', 780).counts('high'), wet, 'high', 1).seasonal.mote, 0)
    const autumn = at('2026-10-15', 960).counts('high')
    assert.equal(falling(autumn, wet, 'high', 1).seasonal.leaf, autumn.leaf)
  })

  void it('heavier rain is more rain', () => {
    const counts = at('2026-07-15', 780).counts('mid')
    const amount = (rain: number) => falling(counts, show({ cloud: 1, rain }), 'mid', 1).rain
    assert.ok(amount(0.18) > 0 && amount(0.18) < amount(0.35) && amount(0.35) < amount(1))
  })
})

void describe('breezeFor', () => {
  void it('is calmer than usual in still air and stronger in wind, within a gentle limit', () => {
    assert.ok(breezeFor(show({ wind: 0 })) < 1)
    assert.ok(breezeFor(show({ wind: 1 })) > 1.5 && breezeFor(show({ wind: 1 })) <= 2.6)
  })
})

void describe('startWeatherFeed', () => {
  const T = Date.parse('2026-12-31T14:00:00Z')
  const settle = () => new Promise<void>((resolve) => { setImmediate(resolve) })
  function page(answer: () => Promise<Response>) {
    let wall = T
    let shown: () => void = () => undefined
    let tick: (() => void) | null = null
    let asked = 0
    const signals: AbortSignal[] = []
    const doc = { hidden: false, addEventListener: (_: string, on: () => void) => { shown = on }, removeEventListener: () => { shown = () => undefined } }
    const model = createWeather()
    const stop = startWeatherFeed(model, {
      ask: (url, init) => {
        assert.equal(url, '/api/weather')
        assert.equal(init?.credentials, 'omit')
        if (init?.signal) signals.push(init.signal)
        asked += 1
        return answer()
      },
      doc,
      wall: () => wall,
      every: (fn, ms) => { assert.equal(ms, ASK_EVERY_MS); tick = fn; return () => { tick = null } },
    })
    return {
      model, stop, signals, asked: () => asked, wall: () => wall,
      pass: (ms: number) => { wall += ms; tick?.() },
      hide: (hidden: boolean) => { doc.hidden = hidden; shown() },
    }
  }
  const rain = () => Promise.resolve(new Response(JSON.stringify({ reading: { cloud: 1, rain: 0.6, snow: 0, fog: 0, wind: 0.2, observedAt: new Date(T).toISOString() } })))

  void it('asks at once, then every 10 minutes', async () => {
    assert.equal(ASK_EVERY_MS, 600_000)
    const p = page(rain)
    await settle()
    assert.equal(p.asked(), 1)
    assert.equal(p.model.at(p.wall() + 8000).rain, 0.6)
    p.pass(ASK_EVERY_MS)
    assert.equal(p.asked(), 2)
    p.stop()
  })

  void it('does not ask while the tab is hidden, and asks again when it comes back', async () => {
    const p = page(rain)
    await settle()
    p.hide(true)
    p.pass(ASK_EVERY_MS)
    p.pass(ASK_EVERY_MS)
    assert.equal(p.asked(), 1)
    p.hide(false)
    assert.equal(p.asked(), 2)
    await settle()
    // Flicking between tabs is not a reason to ask again.
    p.hide(true)
    p.hide(false)
    assert.equal(p.asked(), 2)
    p.stop()
  })

  void it('treats a failed, refused or malformed answer as no reading', async () => {
    for (const bad of [() => Promise.reject(new Error('offline')), () => Promise.resolve(new Response('no', { status: 500 })), () => Promise.resolve(new Response('<html>')), () => Promise.resolve(new Response('{"reading":{"rain":9}}')), () => Promise.resolve(new Response('null'))]) {
      const p = page(bad)
      await settle()
      assert.deepStrictEqual(p.model.at(p.wall() + 60_000), NO_WEATHER)
      p.stop()
    }
  })

  void it('cancels its question and says nothing more once the visitor leaves', async () => {
    let answer: (r: Response) => void = () => undefined
    const p = page(() => new Promise((resolve) => { answer = resolve }))
    p.stop()
    assert.equal(p.signals[0]?.aborted, true)
    answer(await rain())
    await settle()
    assert.deepStrictEqual(p.model.at(p.wall() + 60_000), NO_WEATHER)
    p.pass(ASK_EVERY_MS)
    assert.equal(p.asked(), 1)
  })
})
