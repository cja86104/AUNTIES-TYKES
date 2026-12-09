/**
 * Tykes World T1.7: what the scene shows from the app's own state. Run with `npm test`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Child } from '../src/types.ts'
import { adminWorldStateFrom, parentWorldStateFrom, type WorldUnread } from '../src/world/worldState.ts'

const NONE: WorldUnread = {
  documents: 0, messages: 0, enrollments: 0, dailyReports: 0, inquiries: 0, calendar: 0, roGuide: 0,
}

const kid = (id: string, name: string): Pick<Child, 'id' | 'name'> => ({ id, name })

void describe('adminWorldStateFrom', () => {
  void it('shows nothing new when nothing is unread', () => {
    const s = adminWorldStateFrom({ unread: NONE, hereNow: 0, dueNow: 0, proposalsPending: 0, ro: 'idle' })
    assert.deepStrictEqual(s, {
      messages: 0, documents: 0, inquiries: 0, enrollmentsWaiting: 0, roGuideNew: false,
      hereNow: 0, dueNow: 0, proposalsPending: 0, ro: 'idle',
    })
  })

  void it('carries every count to its own field', () => {
    const s = adminWorldStateFrom({
      unread: { ...NONE, messages: 3, documents: 2, inquiries: 1, enrollments: 4, roGuide: 1 },
      hereNow: 6, dueNow: 2, proposalsPending: 1, ro: 'speaking',
    })
    assert.equal(s.messages, 3)
    assert.equal(s.documents, 2)
    assert.equal(s.inquiries, 1)
    assert.equal(s.enrollmentsWaiting, 4)
    assert.equal(s.roGuideNew, true)
    assert.equal(s.hereNow, 6)
    assert.equal(s.dueNow, 2)
    assert.equal(s.proposalsPending, 1)
    assert.equal(s.ro, 'speaking')
  })
})

void describe('parentWorldStateFrom', () => {
  const scope = { activeKids: [kid('c1', 'Ellie'), kid('c2', 'Sam')], outstanding: 0, overdueCount: 0 }

  void it("shows exactly the family's own enrolled children, here or not", () => {
    const s = parentWorldStateFrom({ unread: NONE, scope, hereIds: new Set(['c2', 'someone-else']) })
    assert.deepStrictEqual(s.kids, [
      { id: 'c1', name: 'Ellie', here: false },
      { id: 'c2', name: 'Sam', here: true },
    ])
  })

  void it('maps unread counts and the invoice tray', () => {
    const s = parentWorldStateFrom({
      unread: { ...NONE, messages: 1, documents: 2, dailyReports: 3, calendar: 4 },
      scope: { ...scope, outstanding: 120, overdueCount: 1 },
      hereIds: new Set(),
    })
    assert.equal(s.messages, 1)
    assert.equal(s.documents, 2)
    assert.equal(s.dailyReports, 3)
    assert.equal(s.calendar, 4)
    assert.equal(s.invoiceOpen, true)
    assert.equal(s.overdue, true)
    const clear = parentWorldStateFrom({ unread: NONE, scope, hereIds: new Set() })
    assert.equal(clear.invoiceOpen, false)
    assert.equal(clear.overdue, false)
  })

  void it('handles a family with no children and one with seven', () => {
    assert.deepStrictEqual(parentWorldStateFrom({ unread: NONE, scope: { ...scope, activeKids: [] }, hereIds: new Set() }).kids, [])
    const seven = Array.from({ length: 7 }, (_, i) => kid(`c${i}`, `Child ${i}`))
    assert.equal(parentWorldStateFrom({ unread: NONE, scope: { ...scope, activeKids: seven }, hereIds: new Set(['c3']) }).kids.length, 7)
  })
})
