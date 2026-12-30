/**
 * Guest (drop-in) rules. Run with `npm test`. `describe()` and `it()` return
 * promises the runner awaits itself; `void` marks each as deliberately not
 * awaited here.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GuestDay, GuestLog, GuestPrivate } from '../src/types.ts'
import {
  describeGuestCorrection,
  guestsForFamily,
  guestLogPayload,
  guestMoney,
  guestPriceState,
  guestProblem,
  guestsNeedingAction,
  guestsOn,
  incidentErrors,
  newGuests,
  guestTimesMoved,
  guestViewers,
  parsePrice,
  type GuestTimes,
} from '../src/lib/guests.ts'

const TODAY = '2026-12-29'
const CTX = { today: TODAY, nowHHmm: '15:00' }

const day = (id: string, patch: Partial<GuestDay> = {}): GuestDay => ({
  id,
  name: 'Mia R.',
  date: TODAY,
  checkIn: '09:05',
  checkOut: null,
  note: '',
  visibleToParents: false,
  audienceFamilyIds: null,
  sharedAt: null,
  version: 1,
  ...patch,
})

const priv = (guestId: string, amount: number | null, paidOn: string | null = null): GuestPrivate => ({
  guestId,
  allergies: '',
  emergencyName: '',
  emergencyPhone: '',
  privateNote: '',
  incident: null,
  amount,
  paidOn,
  paidMethod: '',
})

const draft = (patch: Partial<GuestTimes & { name: string }> = {}) => ({
  name: 'Mia R.',
  date: TODAY,
  checkIn: '09:05',
  checkOut: null,
  ...patch,
})

void describe('guestsOn', () => {
  void it('lists one day, earliest first, and keeps two entries with the same name', () => {
    const list = [
      day('c', { checkIn: '14:00' }),
      day('b', { checkIn: '09:05' }),
      day('a', { checkIn: '09:05' }),
      day('x', { date: '2026-12-28' }),
    ]
    assert.deepEqual(guestsOn(list, TODAY).map((g) => g.id), ['a', 'b', 'c'])
  })
})

void describe('guestProblem', () => {
  void it('accepts a guest who is still here today', () => {
    assert.equal(guestProblem(draft(), null, CTX), null)
  })
  void it('accepts a finished past day', () => {
    assert.equal(guestProblem(draft({ date: '2026-12-01', checkOut: '15:30' }), null, CTX), null)
  })
  void it('refuses each thing that cannot be right', () => {
    assert.equal(guestProblem(draft({ name: '  ' }), null, CTX), 'no-name')
    assert.equal(guestProblem(draft({ date: '' }), null, CTX), 'no-date')
    assert.equal(guestProblem(draft({ date: '2026-12-30' }), null, CTX), 'future-date')
    assert.equal(guestProblem(draft({ checkIn: '' }), null, CTX), 'bad-time')
    assert.equal(guestProblem(draft({ checkOut: '9:5' }), null, CTX), 'bad-time')
    assert.equal(guestProblem(draft({ checkOut: '09:05' }), null, CTX), 'out-not-after-in')
    assert.equal(guestProblem(draft({ checkIn: '15:01' }), null, CTX), 'future-time')
    assert.equal(guestProblem(draft({ checkOut: '16:00' }), null, CTX), 'future-time')
    assert.equal(guestProblem(draft({ date: '2026-12-28' }), null, CTX), 'open-on-past-day')
  })
  void it('lets her fix a price on an old entry whose own times are untouched', () => {
    const before = { date: '2026-12-28', checkIn: '09:05', checkOut: null }
    assert.equal(guestProblem(draft(before), before, CTX), null)
    assert.equal(guestProblem(draft({ ...before, checkIn: '09:10' }), before, CTX), 'open-on-past-day')
  })
})

void describe('guestTimesMoved', () => {
  const before = { date: TODAY, checkIn: '09:05', checkOut: null }
  void it('does not count a first check-out as a correction, unless she gives a reason', () => {
    const after = { ...before, checkOut: '15:00' }
    assert.equal(guestTimesMoved(before, after, ''), false)
    assert.equal(guestTimesMoved(before, after, 'forgot'), true)
  })
  void it('counts any change to a recorded time or the date', () => {
    const out = { ...before, checkOut: '15:00' }
    assert.equal(guestTimesMoved(before, { ...before, checkIn: '09:00' }, ''), true)
    assert.equal(guestTimesMoved(out, { ...out, checkOut: '14:00' }, ''), true)
    assert.equal(guestTimesMoved(out, before, ''), true)
    assert.equal(guestTimesMoved(before, { ...before, date: '2026-12-28' }, ''), true)
    assert.equal(guestTimesMoved(out, out, 'x'), false)
  })
})

void describe('parsePrice', () => {
  void it('reads what she types, and keeps "not typed" apart from zero', () => {
    assert.deepEqual(parsePrice(''), { ok: true, amount: null })
    assert.deepEqual(parsePrice(' $55 '), { ok: true, amount: 55 })
    assert.deepEqual(parsePrice('1,055.50'), { ok: true, amount: 1055.5 })
    assert.deepEqual(parsePrice('0'), { ok: true, amount: 0 })
    assert.deepEqual(parsePrice('55.5'), { ok: true, amount: 55.5 })
  })
  void it('refuses anything that is not a price', () => {
    for (const text of ['-5', '5.555', 'fifty', '5e3', '.', '99999999', '55,50', '1,2', '1,2345', ',5', '1,234,567']) assert.deepEqual(parsePrice(text), { ok: false })
  })
})

void describe('guestViewers', () => {
  const names = new Map([['a', 'Ames'], ['b', 'Brooks'], ['c', 'Chen'], ['d', 'Diaz']])
  void it('names every family, however many', () => {
    assert.equal(guestViewers(true, ['c', 'a', 'b'], names), 'Ames, Brooks, Chen')
    assert.notEqual(guestViewers(true, ['a', 'b', 'c'], names), guestViewers(true, ['a', 'b', 'd'], names))
  })
  void it('never says more people can see it than can', () => {
    assert.equal(guestViewers(false, null, names), 'Only you')
    assert.equal(guestViewers(true, null, names), 'Every family')
    assert.equal(guestViewers(true, ['gone'], names), 'Only you')
  })
})

void describe('guest money', () => {
  void it('totals charged, paid and owed, and counts days with no price', () => {
    const rows = [priv('a', 55, TODAY), priv('b', 40), priv('c', null)]
    assert.deepEqual(guestMoney(rows), { charged: 95, paid: 55, owed: 40, unpriced: 1 })
  })
  void it('adds cents exactly', () => {
    assert.equal(guestMoney([priv('a', 0.1), priv('b', 0.2)]).owed, 0.3)
  })
  void it('treats $0 as priced and settled', () => {
    assert.equal(guestPriceState(priv('a', 0)), 'free')
    assert.equal(guestPriceState(priv('a', null)), 'unpriced')
    assert.equal(guestPriceState(undefined), 'unpriced')
    assert.equal(guestPriceState(priv('a', 5)), 'unpaid')
    assert.equal(guestPriceState(priv('a', 5, TODAY)), 'paid')
    assert.deepEqual(guestMoney([priv('a', 0)]), { charged: 0, paid: 0, owed: 0, unpriced: 0 })
  })
})

void describe('guestsNeedingAction', () => {
  void it('names a missing check-out before money, newest day first, and leaves settled ones out', () => {
    const guests = [
      day('left-open', { date: '2026-12-20' }),
      day('here-now'),
      day('unpaid', { date: '2026-12-22', checkOut: '15:00' }),
      day('unpriced', { date: '2026-12-21', checkOut: '15:00' }),
      day('settled', { date: '2026-12-23', checkOut: '15:00' }),
    ]
    const rows = [priv('left-open', 5), priv('here-now', null), priv('unpaid', 5), priv('unpriced', null), priv('settled', 5, TODAY)]
    assert.deepEqual(
      guestsNeedingAction(guests, rows, TODAY).map((n) => [n.guest.id, n.need]),
      [['unpaid', 'unpaid'], ['unpriced', 'no-price'], ['left-open', 'no-check-out']],
    )
  })
})

void describe('guestLogPayload', () => {
  const blank = { meals: '', naps: '', potty: '', mood: '', activities: '', notes: '', attachments: [] }
  const photo = { storagePath: 'admin/x/p.jpg', fileName: 'p.jpg', size: 1 }
  void it('is null when nothing a family may see was filled in, so an incident alone never makes a log', () => {
    assert.equal(guestLogPayload(blank), null)
    assert.equal(guestLogPayload({ ...blank, meals: '  ', notes: '—', activities: '\n \n' }), null)
  })
  void it('keeps what was filled in and empties the rest', () => {
    assert.deepEqual(guestLogPayload({ ...blank, meals: ' soup ', naps: '—', activities: 'Blocks\n\n Bikes ' }), {
      ...blank,
      meals: 'soup',
      activities: ['Blocks', 'Bikes'],
    })
  })
  void it('counts one photo as a log', () => {
    assert.deepEqual(guestLogPayload({ ...blank, attachments: [photo] })?.attachments, [photo])
  })
})

void describe('incidentErrors', () => {
  const full = {
    time: '10:00', location: 'Yard', description: 'Fell', injury: '', firstAid: '', witnessedBy: '', parentNotified: 'Called Dad',
  }
  void it('needs when, where, what and who was told; the rest is optional', () => {
    assert.deepEqual(incidentErrors(full), {})
    assert.deepEqual(Object.keys(incidentErrors({ ...full, time: '', location: ' ', description: '', parentNotified: '' })), [
      'time', 'location', 'description', 'parentNotified',
    ])
  })
})

void describe('guestsForFamily', () => {
  void it('lists only entries shared with that family, newest day first', () => {
    const list = [
      day('hidden'),
      day('all', { visibleToParents: true, date: '2026-12-20' }),
      day('ours', { visibleToParents: true, audienceFamilyIds: ['f1'] }),
      day('theirs', { visibleToParents: true, audienceFamilyIds: ['f2'] }),
      day('hidden-with-list', { audienceFamilyIds: ['f1'] }),
    ]
    assert.deepEqual(guestsForFamily(list, 'f1').map((g) => g.id), ['ours', 'all'])
    assert.deepEqual(guestsForFamily(list, ''), [])
  })
})

void describe('newGuests', () => {
  const seen = '2026-12-29T12:00:00.000Z'
  const before = '2026-12-29T11:00:00.000+00:00'
  const after = '2026-12-29T13:00:00.000+00:00'
  const log = (guestId: string, postedAt: string): GuestLog => ({
    guestId, meals: 'x', naps: '', potty: '', mood: '', activities: [], notes: '', attachments: [], author: '', postedAt,
  })
  const ids = (sharedAt: string, logs: GuestLog[], seenAt: string | undefined) =>
    newGuests([day('g', { visibleToParents: true, sharedAt })], logs, seenAt).map((g) => g.id)
  void it('is new when never looked, shared since, or a log was posted since', () => {
    assert.deepEqual(ids(before, [], undefined), ['g'])
    assert.deepEqual(ids(after, [], seen), ['g'])
    assert.deepEqual(ids(before, [log('g', after)], seen), ['g'])
  })
  void it('is not new once seen, and ignores another guest\'s log', () => {
    assert.deepEqual(ids(before, [log('g', before)], seen), [])
    assert.deepEqual(ids(before, [log('other', after)], seen), [])
  })
})

void describe('describeGuestCorrection', () => {
  const base = {
    id: 'c', guestId: 'g', beforeDate: TODAY, beforeIn: '09:05', beforeOut: null,
    afterDate: TODAY, afterIn: '09:05', afterOut: null, reason: '', correctedAt: '',
  }
  const same = (value: string) => value
  void it('says only what changed', () => {
    assert.equal(describeGuestCorrection({ ...base, afterIn: '09:00' }, same, same), 'In 09:05 → 09:00')
    assert.equal(
      describeGuestCorrection({ ...base, afterDate: '2026-12-28', afterOut: '15:00' }, same, same),
      `Day ${TODAY} → 2026-12-28; Out none → 15:00`,
    )
  })
})
