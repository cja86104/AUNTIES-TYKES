/**
 * Tykes World T2.4: one GL context for the whole visit. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createContextRecovery } from '../src/world/contextRecovery.ts'
import { createLifecycle } from '../src/world/hostLifecycle.ts'

void describe('host lifecycle', () => {
  void it('creates on the first window, attaches the rest', () => {
    const life = createLifecycle(2000)
    assert.equal(life.acquire(0), 'create')
    assert.equal(life.acquire(10), 'attach')
    assert.equal(life.slots, 2)
  })

  void it('a navigation (release, then acquire inside the grace) never recreates', () => {
    const life = createLifecycle(2000)
    life.acquire(0)
    assert.equal(life.release(100), 'detach')
    assert.equal(life.tick(500), 'none')
    assert.equal(life.acquire(600), 'attach')
    assert.equal(life.tick(5000), 'none')
  })

  void it('leaving the world destroys after the grace period', () => {
    const life = createLifecycle(2000)
    life.acquire(0)
    life.release(100)
    assert.equal(life.tick(2099), 'none')
    assert.equal(life.tick(2100), 'destroy')
    assert.equal(life.tick(9999), 'none')
    assert.equal(life.acquire(10_000), 'create')
  })

  void it('detaches only when the last of two windows goes', () => {
    const life = createLifecycle(2000)
    life.acquire(0)
    life.acquire(0)
    assert.equal(life.release(10), 'none')
    assert.equal(life.slots, 1)
    assert.equal(life.release(20), 'detach')
    assert.equal(life.slots, 0)
  })

  void it('a release with no window is ignored', () => {
    const life = createLifecycle(2000)
    assert.equal(life.release(0), 'none')
    assert.equal(life.slots, 0)
  })
})

void describe('context recovery', () => {
  void it('resumes when the browser gives the context back', () => {
    const r = createContextRecovery({ waitMs: 1500, maxRecreates: 1 })
    assert.equal(r.lost(0), 'wait')
    assert.equal(r.restored(), 'resume')
    assert.equal(r.tick(5000), 'none')
    assert.equal(r.failed, false)
  })

  void it('recreates once on a fresh canvas, then gives up', () => {
    const r = createContextRecovery({ waitMs: 1500, maxRecreates: 1 })
    r.lost(0)
    assert.equal(r.tick(1499), 'none')
    assert.equal(r.tick(1500), 'recreate')
    r.lost(2000)
    assert.equal(r.tick(3500), 'fail')
    assert.equal(r.failed, true)
    assert.equal(r.lost(4000), 'fail')
  })
})
