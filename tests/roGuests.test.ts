/**
 * Ro's guest tools: what goes on the card, and what happens at the tap. Runs
 * the real tools and executors against an in-memory database. Most cases come
 * from the independent review of 2026-12-29. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { describe, it } from 'node:test'
import type { Proposal } from '../api/_lib/ai/audit.ts'
import type { ToolContext } from '../api/_lib/ai/tools/kit.ts'
import { FakeGuestDb } from './support/fakeGuestDb.ts'

register('./support/jsToTs.mjs', import.meta.url)
const { guestTools } = await import('../api/_lib/ai/tools/guests.ts')
const { guestExecutors } = await import('../api/_lib/ai/guestExecutors.ts')
const { todayInZone } = await import('../api/_lib/ai/clock.ts')

const TODAY = todayInZone()
const DAY = '2026-12-01'

interface Card {
  id: string
  title: string
  detail: { label: string; value: string }[]
}
interface Answer {
  ok: boolean
  error?: string
  data?: { action?: Card; reason?: string; guests?: { name: string; seenBy: string }[] }
}

function setup() {
  const db = new FakeGuestDb()
  db.tables.families = ['Ames', 'Brooks', 'Chen', 'Diaz'].map((name, i) => ({ id: `f${String(i + 1)}`, name }))
  // The tools only touch the calls the stand-in has.
  const caller = { id: 'owner', name: 'Auntie', language: 'en', db: db as unknown } as ToolContext['caller']
  const ctx = (): ToolContext => ({
    caller, today: TODAY, instruction: '', model: '', proposedThisTurn: new Map(), seenThisTurn: new Map(),
  })
  const call = async (name: string, args: Record<string, unknown>): Promise<Answer> => {
    const tool = guestTools.find((t) => t.name === name)
    assert.ok(tool)
    return (await tool.execute(args, ctx())) as Answer
  }
  const card = async (name: string, args: Record<string, unknown>): Promise<Card> => {
    const answer = await call(name, args)
    assert.ok(answer.data?.action, `a card, not: ${JSON.stringify(answer)}`)
    return answer.data.action
  }
  const tap = async (shown: Card) => {
    const row = db.row('ai_audit_log', 'id', shown.id)
    const executor = guestExecutors.find((e) => e.tool === row.tool)
    assert.ok(executor)
    // Stored as jsonb, so a round trip through JSON is what an executor really gets.
    const proposal = { tool: row.tool, arguments: JSON.parse(JSON.stringify(row.arguments)) as unknown, childLabel: '' } as Proposal
    return executor.run(ctx(), proposal, null)
  }
  return { db, call, card, tap }
}
const line = (card: Card, label: string): string | undefined => card.detail.find((d) => d.label === label)?.value

void describe('guest_save: what the card says', () => {
  void it('a new guest is seen by only her, and nothing is saved before the tap', async () => {
    const { db, card, tap } = setup()
    const shown = await card('guest_save', { name: 'Leo', checkIn: '00:00' })
    assert.equal(line(shown, 'Who can see it'), 'Only you')
    assert.equal(line(shown, 'Price'), 'no price yet')
    assert.equal(db.tables.guest_days?.length, 0)
    assert.equal((await tap(shown)).ok, true)
    assert.equal(db.tables.guest_days?.[0]?.visible_to_parents, false)
  })
  void it('names every family, and shows a swap of one for another', async () => {
    const { db, card } = setup()
    db.addGuest('g', { date: DAY, visible_to_parents: true, audience_family_ids: ['f1', 'f2', 'f3'] })
    const shown = await card('guest_save', { guestId: 'g', sharing: 'families', familyIds: ['f1', 'f2', 'f4'] })
    assert.equal(line(shown, 'Who can see it'), 'Ames, Brooks, Chen → Ames, Brooks, Diaz')
  })
  void it('a null optional changes nothing', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY, visible_to_parents: true }, { amount: 55, paid_on: DAY, paid_method: 'Cash' })
    const shown = await card('guest_save', { guestId: 'g', name: 'Mila', paid: null, sharing: null, price: null, familyIds: null, clear: null })
    assert.deepEqual(shown.detail.map((d) => d.label), ['Guest', 'Name', 'Who can see it'])
    assert.equal(line(shown, 'Who can see it'), 'Every family')
    assert.equal((await tap(shown)).ok, true)
    assert.equal(db.row('guest_private', 'guest_id', 'g').paid_on, DAY)
  })
  void it('refuses arguments it cannot be sure of', async () => {
    const { db, call } = setup()
    db.addGuest('g', { date: DAY })
    for (const args of [
      { sharing: 'all' },
      { familyIds: ['f1'] },
      { sharing: 'every_family', familyIds: ['f1'] },
      { paid: 'yes' },
      { paidMethod: 'Cash' },
      { price: '55,50' },
      { clear: ['name'] },
    ]) {
      assert.equal((await call('guest_save', { guestId: 'g', ...args })).ok, false, JSON.stringify(args))
    }
    assert.equal((await call('guest_save', { guestId: 'g', sharing: 'families', familyIds: ['f1', 'made-up'] })).data?.action, undefined)
    assert.equal(db.tables.ai_audit_log?.length, 0)
  })
  void it('asks before calling a higher price paid', async () => {
    const { db, call, card } = setup()
    db.addGuest('g', { date: DAY }, { amount: 55, paid_on: DAY, paid_method: 'Cash' })
    assert.match((await call('guest_save', { guestId: 'g', price: 60 })).data?.reason ?? '', /marked paid at \$55\.00/)
    assert.match(line(await card('guest_save', { guestId: 'g', price: 60, paid: false }), 'Price') ?? '', /→ \$60\.00, not paid$/)
  })
  void it('can empty a note, an allergy or a price when she asks', async () => {
    const { db, call, card, tap } = setup()
    db.addGuest('g', { date: DAY, note: 'late pickup' }, { allergies: 'nuts', amount: 55, paid_on: DAY, paid_method: 'Cash' })
    assert.match((await call('guest_save', { guestId: 'g', note: '' })).data?.reason ?? '', /name it in clear/)
    const shown = await card('guest_save', { guestId: 'g', clear: ['note', 'allergies', 'price'] })
    assert.equal(line(shown, 'Note families can read'), 'late pickup → blank')
    assert.equal((await tap(shown)).ok, true)
    const own = db.row('guest_private', 'guest_id', 'g')
    assert.deepEqual([db.row('guest_days', 'id', 'g').note, own.allergies, own.amount, own.paid_on], ['', '', null, null])
  })
})

void describe('cards tapped late', () => {
  void it('a guest changed since the card is not saved over', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY })
    const shown = await card('guest_save', { guestId: 'g', price: 55 })
    Object.assign(db.row('guest_days', 'id', 'g'), { version: 2, note: 'hers' })
    assert.equal((await tap(shown)).ok, false)
    assert.equal(db.row('guest_private', 'guest_id', 'g').amount, null)
  })
  void it('a log written as "Only you" is not posted to families she shared with meanwhile', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY })
    const shown = await card('guest_log_write', { guestId: 'g', notes: 'mom is late paying' })
    assert.equal(line(shown, 'Who can see the log'), 'Only you')
    Object.assign(db.row('guest_days', 'id', 'g'), { visible_to_parents: true })
    const result = await tap(shown)
    assert.match(result.ok ? '' : result.error, /Who can see this guest changed/)
    assert.equal(db.tables.guest_logs?.length, 0)
  })
  void it('never overwrites words she typed after the card was made', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY })
    const shown = await card('guest_log_write', { guestId: 'g', notes: 'from Ro' })
    db.setLog('g', { notes: 'her own words' })
    assert.equal((await tap(shown)).ok, false)
    assert.equal(db.row('guest_logs', 'guest_id', 'g').notes, 'her own words')
  })
  void it('keeps a photo and lines she added to other parts meanwhile', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY })
    const shown = await card('guest_log_write', { guestId: 'g', meals: 'soup' })
    db.setLog('g', { naps: '1-2', attachments: [{ storagePath: 'admin/p.jpg', fileName: 'p.jpg', size: 1 }] })
    assert.equal((await tap(shown)).ok, true)
    const log = db.row('guest_logs', 'guest_id', 'g')
    assert.deepEqual([log.meals, log.naps, (log.attachments as unknown[]).length], ['soup', '1-2', 1])
  })
  void it('does not remove an incident that was rewritten since', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY }, { incident: { description: 'first' } })
    const shown = await card('guest_log_write', { guestId: 'g', removeIncident: true })
    db.row('guest_private', 'guest_id', 'g').incident = { description: 'second' }
    assert.equal((await tap(shown)).ok, false)
    assert.deepEqual(db.row('guest_private', 'guest_id', 'g').incident, { description: 'second' })
  })
  void it('does not delete a log, photo or incident the card never listed', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY })
    const shown = await card('guest_delete', { guestId: 'g' })
    assert.equal(line(shown, 'What goes'), 'their times and price')
    db.setLog('g', { notes: 'x', attachments: [{ storagePath: 'admin/p.jpg', fileName: 'p.jpg', size: 1 }] })
    assert.equal((await tap(shown)).ok, false)
    assert.equal(db.tables.guest_days?.length, 1)
    assert.deepEqual(db.removedFiles, [])
    assert.equal((await tap(await card('guest_delete', { guestId: 'g' }))).ok, true)
    assert.deepEqual([db.tables.guest_days?.length, db.removedFiles], [0, ['admin/p.jpg']])
  })
})

void describe('guest_log_write', () => {
  void it('an incident alone leaves no log, and the card says who sees it', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY, visible_to_parents: true })
    const shown = await card('guest_log_write', {
      guestId: 'g', incident: { time: '10:00', location: 'Yard', description: 'Fell', parentNotified: 'At pickup' },
    })
    assert.equal(line(shown, 'Who can see the incident'), 'Only you, always.')
    assert.equal((await tap(shown)).ok, true)
    assert.equal(db.tables.guest_logs?.length, 0)
  })
  void it('can empty part of a log', async () => {
    const { db, card, tap } = setup()
    db.addGuest('g', { date: DAY })
    db.setLog('g', { meals: 'soup', notes: 'oops' })
    assert.equal((await tap(await card('guest_log_write', { guestId: 'g', clear: ['notes'] }))).ok, true)
    const log = db.row('guest_logs', 'guest_id', 'g')
    assert.deepEqual([log.meals, log.notes], ['soup', ''])
  })
})
