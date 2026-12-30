/**
 * Saving a guest when things go wrong: lost answers, stale forms, two writers.
 * The database is a small stand-in that behaves like save_guest and
 * save_guest_log (migrations 0032, 0033). Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GuestJson, GuestPrivateJson } from '../src/lib/database.types.ts'
import { saveGuestLogSafely, saveGuestSafely, type GuestLogOnFile, type GuestSave } from '../src/lib/guestSave.ts'

class Refused extends Error {
  code = 'P0001'
}
const lost = () => new Error('Failed to fetch')

const guest = (patch: Partial<GuestJson> = {}): GuestJson => ({
  name: 'Mia', date: '2026-12-29', checkIn: '09:05', checkOut: null, note: '', visible: false, audience: null, ...patch,
})
const details: GuestPrivateJson = {
  allergies: '', emergencyName: '', emergencyPhone: '', privateNote: '', amount: 55, paidOn: null, paidMethod: '',
}
const args = (patch: Partial<GuestSave> = {}): GuestSave => ({
  id: 'g', expectedVersion: null, guest: guest(), details, reason: '', ...patch,
})

/** `loseAnswers`: how many saves land but never report back. */
function guestDb(loseAnswers = 0) {
  let row: { version: number; guest: GuestJson; details: GuestPrivateJson | null } | null = null
  let toLose = loseAnswers
  return {
    onFile: () => row,
    edit: (patch: Partial<GuestJson>) => {
      if (row) row = { ...row, version: row.version + 1, guest: { ...row.guest, ...patch } }
    },
    save: (a: GuestSave): Promise<unknown> => {
      if (a.expectedVersion === null) {
        if (row) return Promise.reject(new Refused('duplicate key value violates unique constraint "guest_days_pkey"'))
        row = { version: 1, guest: a.guest, details: a.details }
      } else {
        if (row?.version !== a.expectedVersion) return Promise.reject(new Refused('guest_changed'))
        row = { version: row.version + 1, guest: a.guest, details: a.details ?? row.details }
      }
      if (toLose > 0) {
        toLose -= 1
        return Promise.reject(lost())
      }
      return Promise.resolve(row.version)
    },
    read: () => Promise.resolve(row),
  }
}

void describe('saveGuestSafely', () => {
  void it('a lost answer is reported as unsure, never as saved or refused', async () => {
    const out = await saveGuestSafely(guestDb(1), args())
    assert.equal(out.ok, false)
    assert.equal(!out.ok && out.certain, false)
  })
  void it('trying the same thing again after a lost answer succeeds, once', async () => {
    const db = guestDb(1)
    await saveGuestSafely(db, args())
    assert.equal((await saveGuestSafely(db, args())).ok, true)
    assert.equal(db.onFile()?.version, 1)
  })
  void it('narrowing the sharing on that second try is what ends up on file', async () => {
    const db = guestDb(1)
    await saveGuestSafely(db, args({ guest: guest({ visible: true, audience: null }) }))
    const out = await saveGuestSafely(db, args({ guest: guest({ note: 'new' }) }))
    assert.equal(out.ok, true)
    assert.equal(db.onFile()?.guest.visible, false)
    assert.equal(db.onFile()?.guest.note, 'new')
  })
  void it('does not overwrite someone else who changed that guest in between', async () => {
    const db = guestDb(1)
    await saveGuestSafely(db, args())
    db.edit({ checkOut: '15:00' })
    const out = await saveGuestSafely(db, args({ guest: guest({ note: 'mine' }) }))
    assert.equal(!out.ok && out.why, 'changed')
    assert.equal(db.onFile()?.guest.checkOut, '15:00')
  })
  void it('an edit whose first answer was lost counts as saved on the retry', async () => {
    const db = guestDb()
    await saveGuestSafely(db, args())
    const edit = args({ expectedVersion: 1, guest: guest({ checkOut: '15:00' }) })
    const losing = { ...db, save: (a: GuestSave) => db.save(a).then(() => Promise.reject(lost())) }
    assert.equal((await saveGuestSafely(losing, edit)).ok, false)
    assert.equal((await saveGuestSafely(db, edit)).ok, true)
    assert.equal(db.onFile()?.version, 2)
  })
  void it('a stale edit is refused for certain', async () => {
    const db = guestDb()
    await saveGuestSafely(db, args())
    db.edit({ note: 'theirs' })
    assert.deepEqual(await saveGuestSafely(db, args({ expectedVersion: 1 })), { ok: false, certain: true, why: 'changed', message: '' })
  })
  void it('passes on the reason the database gives', async () => {
    const db = { save: () => Promise.reject(new Refused('save_guest: choose at least one family')), read: () => Promise.resolve(null) }
    assert.deepEqual(await saveGuestSafely(db, args()), { ok: false, certain: true, why: 'other', message: 'choose at least one family' })
  })
})

void describe('saveGuestLogSafely', () => {
  const log = { meals: 'soup', naps: '', potty: '', mood: '', activities: [], notes: '', attachments: [] }
  const empty: GuestLogOnFile = { log: null, incident: null, visible: false, audience: null }
  const refusing = (message: string, onFile: GuestLogOnFile) => ({
    save: () => Promise.reject(new Refused(message)),
    read: () => Promise.resolve(onFile),
  })
  void it('refuses when the log or incident moved on', async () => {
    const out = await saveGuestLogSafely(refusing('guest_log_changed', { ...empty, log: { ...log, meals: 'other' } }), { guestId: 'g', log, incident: null, expected: empty })
    assert.equal(!out.ok && out.certain && out.why, 'changed')
  })
  void it('counts as saved when what is on file is exactly what was sent', async () => {
    const reordered = { ...empty, log: Object.fromEntries(Object.entries(log).reverse()) as typeof log }
    assert.equal((await saveGuestLogSafely(refusing('guest_log_changed', reordered), { guestId: 'g', log, incident: null, expected: empty })).ok, true)
  })
  void it('refuses when who can see the guest changed', async () => {
    const out = await saveGuestLogSafely(refusing('guest_sharing_changed', { ...empty, visible: true }), { guestId: 'g', log, incident: null, expected: empty })
    assert.equal(!out.ok && out.certain && out.why, 'sharing')
  })
  void it('a dropped connection is unsure, so nobody deletes photos the log may list', async () => {
    const out = await saveGuestLogSafely({ save: () => Promise.reject(lost()), read: () => Promise.reject(lost()) }, { guestId: 'g', log, incident: null, expected: empty })
    assert.equal(!out.ok && out.certain, false)
  })
})
