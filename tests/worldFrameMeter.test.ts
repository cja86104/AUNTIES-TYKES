/**
 * Tykes World T2.3: the frame meter (?meter=1). Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createFrameMeter } from '../src/world/frameMeter.ts'

void describe('frameMeter', () => {
  void it('reports median and p95 of what it was given', () => {
    const meter = createFrameMeter(100)
    for (let i = 1; i <= 100; i += 1) meter.add(i)
    assert.deepStrictEqual(meter.stats(), { frames: 100, medianMs: 50.5, p95Ms: 95 })
  })

  void it('is empty before any frame and after a reset', () => {
    const meter = createFrameMeter(10)
    assert.deepStrictEqual(meter.stats(), { frames: 0, medianMs: 0, p95Ms: 0 })
    meter.add(10)
    meter.reset()
    assert.equal(meter.stats().frames, 0)
  })

  void it('keeps only the latest frames once full', () => {
    const meter = createFrameMeter(4)
    for (const ms of [100, 100, 100, 100, 10, 10, 10, 10]) meter.add(ms)
    assert.deepStrictEqual(meter.stats(), { frames: 4, medianMs: 10, p95Ms: 10 })
  })

  void it('ignores impossible frame times (a hidden tab, a clock jump)', () => {
    const meter = createFrameMeter(10)
    for (const ms of [0, -5, Number.NaN, 2000, 16]) meter.add(ms)
    assert.deepStrictEqual(meter.stats(), { frames: 1, medianMs: 16, p95Ms: 16 })
  })
})
