/**
 * Live weather over the Yard (blueprint §06A, phase 7W): which readings count,
 * how long they last, and how the yard eases between them. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NO_WEATHER, STALE_MS, createWeather, isFresh, readingFrom, type Reading } from '../src/world/weather.ts'

const T = Date.parse('2026-11-01T05:30:00Z') // Half an hour before Eastern clocks go back.
const MINUTE = 60_000
const reading = (over: Partial<Reading> = {}): Reading => ({
  cloud: 1, rain: 0.6, snow: 0, fog: 0, wind: 0.4, observedAt: new Date(T).toISOString(), ...over,
})

void describe('readingFrom', () => {
  void it('takes a whole reading and nothing else that came with it', () => {
    assert.deepStrictEqual(readingFrom({ ...reading(), station: 'KCXY' }), reading())
  })

  void it('refuses anything malformed instead of guessing', () => {
    const { wind: _wind, ...missing } = reading()
    for (const bad of [null, undefined, 'rain', [], {}, missing, { ...reading(), rain: 1.2 }, { ...reading(), snow: -0.1 },
      { ...reading(), fog: Number.NaN }, { ...reading(), cloud: '1' }, { ...reading(), observedAt: 'yesterday' }, { ...reading(), observedAt: 5 }]) {
      assert.equal(readingFrom(bad), null)
    }
  })
})

void describe('isFresh', () => {
  void it('lasts 90 minutes, across the clocks going back', () => {
    assert.equal(STALE_MS, 90 * MINUTE)
    assert.equal(isFresh(reading(), T), true)
    assert.equal(isFresh(reading(), T + 90 * MINUTE), true)
    assert.equal(isFresh(reading(), T + 90 * MINUTE + 1), false)
  })

  void it('allows a slightly slow visitor clock but not a reading from the future', () => {
    assert.equal(isFresh(reading(), T - 5 * MINUTE), true)
    assert.equal(isFresh(reading(), T - 11 * MINUTE), false)
  })
})

void describe('createWeather', () => {
  void it('shows nothing until something is known', () => {
    const weather = createWeather()
    assert.deepStrictEqual(weather.at(T), NO_WEATHER)
    weather.report(null, T)
    assert.deepStrictEqual(weather.at(T + MINUTE), NO_WEATHER)
  })

  void it('brings the first reading in over 8 seconds, without a pop', () => {
    const weather = createWeather()
    weather.report(reading(), T)
    let last = weather.at(T).rain
    assert.equal(last, 0)
    for (let ms = 16; ms <= 8000; ms += 16) {
      const { rain } = weather.at(T + ms)
      assert.ok(rain >= last && rain - last < 0.01, `${last} to ${rain}`)
      last = rain
    }
    assert.deepStrictEqual(weather.at(T + 8000), { cloud: 1, rain: 0.6, snow: 0, fog: 0, wind: 0.4, wet: weather.at(T + 8000).wet, known: 1 })
    assert.ok(weather.at(T + 8000).wet > 0.6)
  })

  void it('takes a minute over later changes, starting from what is showing', () => {
    const weather = createWeather()
    weather.report(reading(), T)
    const middle = weather.at(T + 4000)
    weather.report(reading({ rain: 1 }), T + 4000)
    assert.deepStrictEqual(weather.at(T + 4000), middle)
    assert.ok(weather.at(T + 34_000).rain < 1)
    assert.equal(weather.at(T + 64_000).rain, 1)
  })

  void it('does not restart for the same weather reported again', () => {
    const weather = createWeather()
    weather.report(reading(), T)
    weather.report(reading({ observedAt: new Date(T + 1000).toISOString() }), T + 4000)
    assert.equal(weather.at(T + 8000).rain, 0.6)
  })

  void it('goes back to the calendar yard when the weather cannot be read', () => {
    const weather = createWeather()
    weather.report(reading(), T)
    weather.report(null, T + 10_000)
    assert.ok(weather.at(T + 40_000).known > 0)
    assert.deepStrictEqual(weather.at(T + 70_000), NO_WEATHER)
  })

  void it('ignores a reading that is already stale', () => {
    const weather = createWeather()
    weather.report(reading(), T + 91 * MINUTE)
    assert.deepStrictEqual(weather.at(T + 92 * MINUTE), NO_WEATHER)
  })

  void it('lets a reading run out by itself, and never holds an old storm after the tab sleeps', () => {
    const watched = createWeather()
    watched.report(reading(), T)
    assert.equal(watched.at(T + 90 * MINUTE).rain, 0.6)
    assert.ok(watched.at(T + 90 * MINUTE + 30_000).rain < 0.6)
    assert.deepStrictEqual(watched.at(T + 91 * MINUTE + 1), NO_WEATHER)
    const slept = createWeather()
    slept.report(reading(), T)
    slept.at(T + 10_000)
    assert.deepStrictEqual(slept.at(T + 600 * MINUTE), NO_WEATHER)
  })

  void it('a newer reading of the same weather keeps it from running out', () => {
    const weather = createWeather()
    weather.report(reading(), T)
    weather.report(reading({ observedAt: new Date(T + 60 * MINUTE).toISOString() }), T + 60 * MINUTE)
    assert.equal(weather.at(T + 120 * MINUTE).rain, 0.6)
  })

  void it('holds a fixed state for the lab', () => {
    const weather = createWeather()
    weather.hold({ cloud: 1, rain: 0, snow: 0.5, fog: 0, wind: 0 })
    const shown = weather.at(T + 600 * MINUTE)
    assert.equal(shown.snow, 0.5)
    assert.equal(shown.known, 1)
    assert.equal(shown.wet, 0)
    weather.hold(null)
    assert.deepStrictEqual(weather.at(T), NO_WEATHER)
  })
})
