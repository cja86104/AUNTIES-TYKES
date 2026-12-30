import { useMemo, useState } from 'react'
import { Button, Card } from './ui'
import GuestEditor from './GuestEditor'
import GuestPriceBadge from './GuestPriceBadge'
import { useStore } from '../store/useStore'
import { guestMoney, guestsNeedingAction } from '../lib/guests'
import { fmtDate, money, todayISO } from '../lib/helpers'
import type { GuestDay } from '../types'

const SHOWN = 8

/**
 * Drop-in guest money, on its own: an invoice has to belong to a family and a
 * guest has none, so these amounts are never part of the family totals above.
 */
export default function GuestBillingCard() {
  const guestDays = useStore((s) => s.guestDays)
  const guestPrivate = useStore((s) => s.guestPrivate)
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState<GuestDay | null>(null)

  const totals = useMemo(() => guestMoney(guestPrivate), [guestPrivate])
  /** Whoever still needs something first, then everyone else; newest day first in both. */
  const ordered = useMemo(() => {
    const open = guestsNeedingAction(guestDays, guestPrivate, todayISO()).map((n) => n.guest)
    const openIds = new Set(open.map((g) => g.id))
    const rest = guestDays.filter((g) => !openIds.has(g.id)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    return [...open, ...rest]
  }, [guestDays, guestPrivate])

  const figures = [
    { label: 'Charged', value: money(totals.charged) },
    { label: 'Paid', value: money(totals.paid) },
    { label: 'Still owed', value: money(totals.owed) },
  ]
  const shown = showAll ? ordered : ordered.slice(0, SHOWN)

  return (
    <>
      {guestDays.length > 0 && (
        <Card className="mt-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Drop-in guests</h2>
            <p className="mt-1 text-xs text-slate-500">
              Kept apart from the family totals above.
              {totals.unpriced > 0 && ` ${totals.unpriced} ${totals.unpriced === 1 ? 'guest has' : 'guests have'} no price yet.`}
            </p>
            <dl className="mt-4 grid grid-cols-3 gap-3">
              {figures.map((f) => (
                <div key={f.label}>
                  <dt className="text-xs font-semibold text-slate-500">{f.label}</dt>
                  <dd className="font-display text-lg font-extrabold text-slate-900">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <ul className="divide-y divide-slate-100">
            {shown.map((guest) => (
              <li key={guest.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-[8rem] flex-1">
                  <p className="text-sm font-bold text-slate-900">{guest.name}</p>
                  <p className="text-xs text-slate-500">{fmtDate(guest.date, 'EEE, MMM d, yyyy')}</p>
                </div>
                <GuestPriceBadge details={guestPrivate.find((p) => p.guestId === guest.id)} />
                <Button size="sm" variant="ghost" aria-label={`Open guest ${guest.name}`} onClick={() => setEditing(guest)}>
                  Open
                </Button>
              </li>
            ))}
          </ul>
          {ordered.length > SHOWN && (
            <div className="border-t border-slate-100 px-5 py-3">
              <Button size="sm" variant="ghost" onClick={() => setShowAll((all) => !all)}>
                {showAll ? 'Show fewer' : `Show all ${ordered.length}`}
              </Button>
            </div>
          )}
        </Card>
      )}
      {editing && <GuestEditor key={editing.id} guest={editing} date={editing.date} onClose={() => setEditing(null)} />}
    </>
  )
}
