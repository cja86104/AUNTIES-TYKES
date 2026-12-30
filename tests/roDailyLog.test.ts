/** Ro's daily-log card, and what happens when it is tapped late. Run with `npm test`. */
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { describe, it } from 'node:test'
import type { Proposal } from '../api/_lib/ai/audit.ts'
import type { ToolContext } from '../api/_lib/ai/tools/kit.ts'
import { FakeGuestDb } from './support/fakeGuestDb.ts'

register('./support/jsToTs.mjs', import.meta.url)
const { recordTools } = await import('../api/_lib/ai/tools/records.ts')
const { findExecutor } = await import('../api/_lib/ai/execute.ts')

const DAY = '2026-12-01'
interface Card {
  id: string
  detail: { label: string; value: string }[]
}
interface Answer {
  ok: boolean
  error?: string
  data?: { action?: Card; reason?: string }
}
const incident = { time: '10:00', location: 'Yard', description: 'Fell', injury: '', firstAid: '', witnessedBy: '', parentNotified: 'Called', recordedAt: 't' }

function setup(log?: Record<string, unknown>) {
  const db = new FakeGuestDb()
  db.tables.families = [{ id: 'f1', name: 'Ames' }]
  db.tables.children = [{ id: 'c1', name: 'Ellie', family_id: 'f1' }]
  const write = (over: Record<string, unknown>) => {
    db.tables.daily_logs = [{
      id: 'dl1', child_id: 'c1', date: DAY, meals: '', naps: '', potty: '', mood: '', notes: '', activities: [],
      photos: [], attachments: [], incident: null, ...over,
    }]
  }
  if (log) write(log)
  const caller = { id: 'owner', name: 'Auntie', language: 'en', db: db as unknown } as ToolContext['caller']
  const ctx = (): ToolContext => ({
    caller, today: '2026-12-02', instruction: '', model: '', proposedThisTurn: new Map(), seenThisTurn: new Map(),
  })
  const call = async (args: Record<string, unknown>): Promise<Answer> => {
    const tool = recordTools.find((t) => t.name === 'dailyLog_write')
    assert.ok(tool)
    return (await tool.execute({ childId: 'c1', date: DAY, ...args }, ctx())) as Answer
  }
  const card = async (args: Record<string, unknown>): Promise<Card> => {
    const answer = await call(args)
    assert.ok(answer.data?.action, `a card, not: ${JSON.stringify(answer)}`)
    return answer.data.action
  }
  const tap = async (shown: Card) => {
    const row = db.row('ai_audit_log', 'id', shown.id)
    const executor = findExecutor('dailyLog.write')
    assert.ok(executor)
    const proposal = { tool: row.tool, arguments: JSON.parse(JSON.stringify(row.arguments)) as unknown, childLabel: 'Ellie' } as Proposal
    return executor.run(ctx(), proposal, null)
  }
  const file = () => db.row('daily_logs', 'child_id', 'c1')
  return { db, write, call, card, tap, file }
}

void describe("Ro's daily log", () => {
  void it('writes a new log, and updates only what was given', async () => {
    const { card, tap, file } = setup()
    assert.equal((await tap(await card({ meals: 'soup' }))).ok, true)
    Object.assign(file(), { photos: [], attachments: [] })
    assert.equal((await tap(await card({ notes: 'great day', clear: null }))).ok, true)
    assert.deepEqual([file().meals, file().notes], ['soup', 'great day'])
  })
  void it('never overwrites words she typed after the card was made', async () => {
    const { write, card, tap, file } = setup({ notes: 'early' })
    const shown = await card({ notes: 'from Ro' })
    write({ notes: 'her own words' })
    const result = await tap(shown)
    assert.match(result.ok ? '' : result.error, /changed after I wrote that card/)
    assert.equal(file().notes, 'her own words')
  })
  void it('nor a log she started herself on a day that had none', async () => {
    const { write, card, tap, file } = setup()
    const shown = await card({ meals: 'from Ro' })
    write({ meals: 'hers' })
    assert.equal((await tap(shown)).ok, false)
    assert.equal(file().meals, 'hers')
  })
  void it('nor her activities or an incident she rewrote', async () => {
    const { write, card, tap } = setup({ activities: ['Blocks'], incident })
    const activities = await card({ activities: ['Bikes'] })
    const removal = await card({ removeIncident: true, notes: 'x' })
    write({ activities: ['Blocks', 'Paint'], incident: { ...incident, description: 'Slipped' } })
    assert.equal((await tap(activities)).ok, false)
    assert.equal((await tap(removal)).ok, false)
  })
  void it('keeps what she added to other parts meanwhile', async () => {
    const { write, card, tap, file } = setup({ meals: 'soup' })
    const shown = await card({ notes: 'from Ro' })
    write({ meals: 'soup', naps: '1-2', attachments: [{ storagePath: 'p', fileName: 'p.jpg', size: 1 }] })
    assert.equal((await tap(shown)).ok, true)
    assert.deepEqual([file().naps, file().notes, (file().attachments as unknown[]).length], ['1-2', 'from Ro', 1])
  })
  void it('can empty a part when she asks, and the card says so', async () => {
    const { card, tap, file } = setup({ meals: 'soup', notes: 'oops', activities: ['Blocks'] })
    const shown = await card({ clear: ['notes', 'activities'] })
    assert.deepEqual(shown.detail.filter((d) => d.value === 'removed').map((d) => d.label), ['Notes', 'Activities'])
    assert.equal((await tap(shown)).ok, true)
    assert.deepEqual([file().meals, file().notes, file().activities], ['soup', '', []])
  })
  void it('will not leave a family an empty report', async () => {
    const { db, write, call, card, tap } = setup({ notes: 'oops', naps: '1-2' })
    assert.match((await call({ clear: ['notes', 'naps'] })).data?.reason ?? '', /nothing in it/)
    const shown = await card({ clear: ['notes'] })
    write({ notes: 'oops' })
    assert.equal((await tap(shown)).ok, false)
    db.tables.daily_logs = []
    assert.match((await call({ clear: ['notes'] })).data?.reason ?? '', /no log for that day/)
    assert.equal((await call({ clear: ['mood swings'] })).ok, false)
  })
})
