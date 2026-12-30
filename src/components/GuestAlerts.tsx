import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, UserPlus } from 'lucide-react'
import { Button, Card } from './ui'
import GuestEditor from './GuestEditor'
import { useStore } from '../store/useStore'
import { guestsNeedingAction, guestsOn, type GuestNeed } from '../lib/guests'
import { fmtDate, money, todayISO } from '../lib/helpers'
import type { GuestDay } from '../types'

/** How many to list before pointing at Billing. */
const SHOWN = 4

/** Dashboard alert: guests here now, and past guests still missing a check-out, a price or a payment. */
export default function GuestAlerts() {
  const guestDays = useStore((s) => s.guestDays)
  const guestPrivate = useStore((s) => s.guestPrivate)
  const [editing, setEditing] = useState<GuestDay | null>(null)
  const today = todayISO()

  const hereNow = useMemo(() => guestsOn(guestDays, today).filter((g) => g.checkOut === null), [guestDays, today])
  const needs = useMemo(() => guestsNeedingAction(guestDays, guestPrivate, today), [guestDays, guestPrivate, today])

  const needText = ({ guest, need }: GuestNeed): string => {
    if (need === 'no-check-out') return 'was never checked out'
    if (need === 'no-price') return 'has no price yet'
    return `has not paid ${money(guestPrivate.find((p) => p.guestId === guest.id)?.amount)}`
  }

  return (
    <>
      {(hereNow.length > 0 || needs.length > 0) && (
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
              <UserPlus size={18} className="text-[#3F8570]" /> Guests
            </h2>
            <Link to="/admin/attendance" className="inline-flex items-center gap-1 text-xs font-semibold text-[#3F8570] hover:underline">
              Attendance <ArrowRight size={12} />
            </Link>
          </div>
          {hereNow.length > 0 && (
            <p className="mt-2 text-sm text-slate-700">
              Here now: <strong className="font-semibold">{hereNow.map((g) => g.name).join(', ')}</strong>
            </p>
          )}
          {needs.length > 0 && (
            <ul className="mt-3 space-y-2">
              {needs.slice(0, SHOWN).map((item) => (
                <li key={item.guest.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2">
                  <span className="text-sm text-amber-900">
                    <strong className="font-semibold">{item.guest.name}</strong> ({fmtDate(item.guest.date, 'MMM d')}) {needText(item)}.
                  </span>
                  <Button size="sm" variant="outline" aria-label={`Open guest ${item.guest.name}`} onClick={() => setEditing(item.guest)}>
                    Open
                  </Button>
                </li>
              ))}
              {needs.length > SHOWN && (
                <li>
                  <Link to="/admin/billing" className="text-xs font-semibold text-[#3F8570] hover:underline">
                    And {needs.length - SHOWN} more in Billing
                  </Link>
                </li>
              )}
            </ul>
          )}
        </Card>
      )}
      {editing && <GuestEditor key={editing.id} guest={editing} date={editing.date} onClose={() => setEditing(null)} />}
    </>
  )
}
