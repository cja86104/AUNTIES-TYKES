import { useMemo, useState } from 'react'
import { Clock, Eye, EyeOff, LogOut, NotebookPen, Pencil, Trash2, UserPlus } from 'lucide-react'
import { Avatar, Badge, Button, Card, Modal } from './ui'
import GuestLogEditor from './GuestLogEditor'
import GuestPriceBadge from './GuestPriceBadge'
import { useStore } from '../store/useStore'
import { guestsOn, guestViewers } from '../lib/guests'
import { fmtDate, fmtTime, todayISO } from '../lib/helpers'
import type { GuestDay } from '../types'

/** One day's guests on the owner's Attendance page. Nothing is shown on a day with none. */
export default function GuestAttendanceCard({ date, onEdit }: { date: string; onEdit: (guest: GuestDay) => void }) {
  const guestDays = useStore((s) => s.guestDays)
  const guestPrivate = useStore((s) => s.guestPrivate)
  const guestLogs = useStore((s) => s.guestLogs)
  const families = useStore((s) => s.families)
  const checkOutGuest = useStore((s) => s.checkOutGuest)
  const deleteGuest = useStore((s) => s.deleteGuest)
  const pushToast = useStore((s) => s.pushToast)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [writing, setWriting] = useState<GuestDay | null>(null)
  const [confirming, setConfirming] = useState<GuestDay | null>(null)

  const guests = useMemo(() => guestsOn(guestDays, date), [guestDays, date])
  const familyNames = useMemo(() => new Map(families.map((f) => [f.id, f.name])), [families])
  const isToday = date === todayISO()

  const doCheckOut = async (guest: GuestDay) => {
    setBusyId(guest.id)
    if (await checkOutGuest(guest.id)) pushToast({ title: `${guest.name} checked out` })
    setBusyId(null)
  }

  const doDelete = async () => {
    if (!confirming) return
    setBusyId(confirming.id)
    if (await deleteGuest(confirming.id)) {
      pushToast({ tone: 'info', title: `${confirming.name} was deleted` })
      setConfirming(null)
    }
    setBusyId(null)
  }

  // The log form and the delete question sit outside the list, so a change made
  // elsewhere that empties the list never closes them under her.
  return (
    <>
      {guests.length > 0 && (
        <Card className="mt-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
              <UserPlus size={18} className="text-[#3F8570]" /> Guests <Badge tone="neutral">{guests.length}</Badge>
            </h2>
            <p className="mt-1 text-xs text-slate-500">Drop-ins who are not enrolled. They are not counted with your children above.</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {guests.map((guest) => {
              const details = guestPrivate.find((p) => p.guestId === guest.id)
              const hasLog = guestLogs.some((l) => l.guestId === guest.id) || details?.incident != null
              return (
                <li key={guest.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <div className="flex min-w-[10rem] flex-1 items-center gap-3">
                    <Avatar name={guest.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold text-slate-900">{guest.name}</p>
                      <p className="text-xs text-slate-600">
                        <span className="whitespace-nowrap">In {fmtTime(guest.checkIn)}</span> ·{' '}
                        <span className="whitespace-nowrap">
                          {guest.checkOut ? `Out ${fmtTime(guest.checkOut)}` : isToday ? 'Still here' : 'No check-out'}
                        </span>
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                        {guest.visibleToParents ? <Eye size={12} className="shrink-0" /> : <EyeOff size={12} className="shrink-0" />}
                        <span>Seen by: {guestViewers(guest.visibleToParents, guest.audienceFamilyIds, familyNames)}</span>
                      </p>
                      {guest.note && <p className="mt-0.5 text-xs italic text-slate-500">{guest.note}</p>}
                      {details?.allergies && (
                        <p className="mt-0.5 text-xs font-semibold text-rose-700">Allergies: {details.allergies}</p>
                      )}
                      {!isToday && guest.checkOut === null && (
                        <button
                          type="button"
                          onClick={() => onEdit(guest)}
                          className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
                        >
                          <Clock size={12} /> No check-out — add one
                        </button>
                      )}
                    </div>
                  </div>
                  <GuestPriceBadge details={details} />
                  <div className="flex shrink-0 basis-full flex-wrap gap-1.5 sm:basis-auto">
                    {isToday && guest.checkOut === null && (
                      <Button size="sm" variant="outline" disabled={busyId === guest.id} onClick={() => void doCheckOut(guest)}>
                        <LogOut size={14} /> Out
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" aria-label={`Edit guest ${guest.name}`} onClick={() => onEdit(guest)}>
                      <Pencil size={14} /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`${hasLog ? 'Edit' : 'Write'} log for ${guest.name}`} onClick={() => setWriting(guest)}>
                      <NotebookPen size={14} /> {hasLog ? 'Edit log' : 'Write log'}
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Delete guest ${guest.name}`} onClick={() => setConfirming(guest)}>
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {writing && <GuestLogEditor key={writing.id} guest={writing} onClose={() => setWriting(null)} />}

      <Modal
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={`Delete ${confirming?.name ?? 'this guest'}?`}
        description={confirming ? fmtDate(confirming.date, 'EEEE, MMMM d') : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              Keep
            </Button>
            <Button variant="danger" disabled={busyId !== null} onClick={() => void doDelete()}>
              Delete guest
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          This removes the guest's times, log, price and private details for this day, for you and for any family who
          could see them. It cannot be undone.
        </p>
      </Modal>
    </>
  )
}
