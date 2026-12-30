/** Saving a child's report: what counts as saved, refused and unsure. Run with `npm test`. */
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { describe, it } from 'node:test'
import type { DailyLog } from '../src/types.ts'

register('./support/jsToTs.mjs', import.meta.url)
const { saveDailyLogSafely } = await import('../src/lib/dailyLogSave.ts')

const report = (over: Partial<DailyLog> = {}): DailyLog => ({
  id: 'dl1', childId: 'c1', date: '2026-12-01', meals: 'soup', naps: '', potty: '', mood: '', activities: [],
  notes: '', photos: [], attachments: [], incident: null, author: 'Auntie', postedAt: 't', ...over,
})
const answered = (message: string) => Object.assign(new Error(message), { code: '23514' })

/** A database holding one report. `lose`: the next save lands but its answer does not come back. */
function setup(file: DailyLog | null) {
  const db = { file, saves: 0, lose: false, refuse: false, offline: false }
  const io = {
    read: () => (db.offline ? Promise.reject(new Error('Failed to fetch')) : Promise.resolve(db.file)),
    save: (log: DailyLog) => {
      if (db.refuse) return Promise.reject(answered('refused'))
      db.saves += 1
      db.file = log
      if (!db.lose) return Promise.resolve()
      db.lose = false
      return Promise.reject(new Error('Failed to fetch'))
    },
  }
  return { db, io }
}

void describe('saveDailyLogSafely', () => {
  void it('saves an edit of what is on file', async () => {
    const { db, io } = setup(report())
    assert.deepEqual(await saveDailyLogSafely(io, report({ notes: 'hi' }), report()), { ok: true })
    assert.equal(db.file?.notes, 'hi')
  })
  void it('never saves over something written while the form was open', async () => {
    const { db, io } = setup(report({ notes: 'from Ro' }))
    const outcome = await saveDailyLogSafely(io, report({ meals: 'pasta' }), report())
    assert.equal(outcome.ok ? '' : outcome.why, 'changed')
    assert.deepEqual([db.saves, db.file?.notes], [0, 'from Ro'])
  })
  void it('does not bring back a report that was deleted', async () => {
    const { db, io } = setup(null)
    const outcome = await saveDailyLogSafely(io, report({ notes: 'x' }), report())
    assert.match(outcome.ok ? '' : outcome.message, /was deleted/)
    assert.equal(db.saves, 0)
  })
  void it('a lost answer is unsure, and trying the same again is saved, once', async () => {
    const { db, io } = setup(report())
    db.lose = true
    const first = await saveDailyLogSafely(io, report({ notes: 'hi' }), report())
    assert.equal(first.ok || first.certain, false)
    assert.deepEqual(await saveDailyLogSafely(io, report({ notes: 'hi' }), report()), { ok: true })
    assert.equal(db.saves, 1)
  })
  void it('offline before anything was sent is still unsure: an earlier try may have landed', async () => {
    const { db, io } = setup(report())
    db.offline = true
    const outcome = await saveDailyLogSafely(io, report({ notes: 'hi' }), report())
    assert.equal(outcome.ok || outcome.certain, false)
  })
  void it('a refusal from the database itself is certain', async () => {
    const { db, io } = setup(null)
    db.refuse = true
    const outcome = await saveDailyLogSafely(io, report(), null)
    assert.deepEqual(outcome, { ok: false, certain: true, why: 'other', message: 'refused' })
  })
  void it('a new report tried twice is one report, holding what she wants now', async () => {
    const { db, io } = setup(null)
    db.lose = true
    await saveDailyLogSafely(io, report({ notes: 'first' }), null)
    assert.deepEqual(await saveDailyLogSafely(io, report({ notes: 'second' }), null), { ok: true })
    assert.equal(db.file?.notes, 'second')
  })
})
