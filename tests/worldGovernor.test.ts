/**
 * Tykes World T2.3: the governor lowers particles, never the scene. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createGovernor, GOVERNOR_FLOOR } from '../src/world/governor.ts'

const feed = (governor: ReturnType<typeof createGovernor>, ms: number, frames: number) => {
  for (let i = 0; i < frames; i += 1) governor.report(ms)
  return governor.scale
}

void describe('governor', () => {
  void it('starts at full particles and stays there when frames are on time', () => {
    const g = createGovernor({ budgetMs: 16.7, windowFrames: 30 })
    assert.equal(g.scale, 1)
    assert.equal(feed(g, 10, 300), 1)
  })

  void it('halves particles after a slow window, down to the floor and no further', () => {
    const g = createGovernor({ budgetMs: 16.7, windowFrames: 30 })
    assert.equal(feed(g, 30, 30), 0.5)
    assert.equal(feed(g, 30, 30), 0.25)
    assert.equal(feed(g, 30, 600), GOVERNOR_FLOOR)
    assert.equal(GOVERNOR_FLOOR, 0.25)
  })

  void it('comes back up only after three good windows in a row', () => {
    const g = createGovernor({ budgetMs: 16.7, windowFrames: 30 })
    feed(g, 30, 60)
    assert.equal(g.scale, 0.25)
    assert.equal(feed(g, 8, 60), 0.25)
    assert.equal(feed(g, 8, 30), 0.5)
    feed(g, 30, 30)
    assert.equal(g.scale, 0.25)
  })

  void it('ignores a frame time in the dead band', () => {
    const g = createGovernor({ budgetMs: 16.7, windowFrames: 30 })
    assert.equal(feed(g, 16, 300), 1)
  })
})
