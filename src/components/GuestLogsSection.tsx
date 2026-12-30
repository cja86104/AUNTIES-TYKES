import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, NotebookPen, Pencil, Trash2, UserPlus } from 'lucide-react'
import { Badge, Button, Card, Modal } from './ui'
import GuestLogCard from './GuestLogCard'
import { useStore } from '../store/useStore'
import { audienceLabel } from '../lib/documentAudience'
import { guestLogOnFile } from '../lib/guestSave'
import { fmtDate } from '../lib/helpers'
import { removeDocumentFile } from '../lib/storage'
import type { GuestDay } from '../types'

export interface GuestLogsSectionProps {
  /** The guests the page's week, date and search are showing, in order. */
  guests: readonly GuestDay[]
  /** Opens the log form, which the page owns: the list can empty while she writes. */
  onWrite: (guest: GuestDay) => void
}

/** Guests on the owner's Daily logs page: the logs written, and who still has none. */
export default function GuestLogsSection({ guests, onWrite }: GuestLogsSectionProps) {
  const guestLogs = useStore((s) => s.guestLogs)
  const guestPrivate = useStore((s) => s.guestPrivate)
  const families = useStore((s) => s.families)
  const saveGuestLog = useStore((s) => s.saveGuestLog)
  const pushToast = useStore((s) => s.pushToast)
  const [confirming, setConfirming] = useState<GuestDay | null>(null)
  const [busy, setBusy] = useState(false)

  const names = useMemo(() => new Map(families.map((f) => [f.id, f.name])), [families])
  const rows = guests.map((guest) => ({
    guest,
    log: guestLogs.find((l) => l.guestId === guest.id),
    incident: guestPrivate.find((p) => p.guestId === guest.id)?.incident ?? null,
  }))
  const withLog = rows.filter((r) => r.log !== undefined || r.incident !== null)
  const without = rows.filter((r) => r.log === undefined && r.incident === null)

  const doDelete = async () => {
    if (!confirming || busy) return
    const log = guestLogs.find((l) => l.guestId === confirming.id) ?? null
    const incident = guestPrivate.find((p) => p.guestId === confirming.id)?.incident ?? null
    const files = log?.attachments ?? []
    setBusy(true)
    const expected = guestLogOnFile(confirming, log, incident)
    const done = (await saveGuestLog({ guestId: confirming.id, log: null, incident: null, expected })) === 'saved'
    setBusy(false)
    if (!done) return
    for (const file of files) {
      void removeDocumentFile(file.storagePath).catch((error: unknown) => {
        pushToast({
          tone: 'error',
          title: 'The log went, a file stayed',
          description: error instanceof Error ? error.message : `${file.fileName} could not be removed.`,
        })
      })
    }
    pushToast({ tone: 'info', title: 'Guest log deleted' })
    setConfirming(null)
  }

  return (
    <section className="mt-8">
      <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-bold text-slate-900">
        <UserPlus size={18} className="text-[#3F8570]" /> Guests <Badge tone="neutral">{guests.length}</Badge>
      </h2>

      {guests.length === 0 && (
        <p className="text-sm text-slate-500">
          No guests to show here. Add a guest on{' '}
          <Link to="/admin/attendance" className="font-semibold text-[#3F8570] hover:underline">
            Attendance
          </Link>{' '}
          first, then write their log.
        </p>
      )}

      {without.length > 0 && (
        <Card className="mb-5 divide-y divide-slate-100">
          {without.map(({ guest }) => (
            <div key={guest.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <p className="text-sm text-slate-700">
                <strong className="font-semibold text-slate-900">{guest.name}</strong> · {fmtDate(guest.date, 'EEE, MMM d')} · no log yet
              </p>
              <Button size="sm" variant="outline" aria-label={`Write log for ${guest.name}`} onClick={() => onWrite(guest)}>
                <NotebookPen size={14} /> Write log
              </Button>
            </div>
          ))}
        </Card>
      )}

      {withLog.length > 0 && (
        <div className="grid gap-5 xl:grid-cols-2">
          {withLog.map(({ guest, log, incident }, i) => (
            <GuestLogCard
              key={guest.id}
              guest={guest}
              log={log}
              incident={incident}
              index={i}
              incidentFooter={
                <p className="flex items-center gap-2 text-sm text-rose-900">
                  <Lock size={14} /> Only you see this incident.
                </p>
              }
              actions={
                <div className="flex flex-wrap items-center gap-1">
                  <Badge tone="neutral">
                    {guest.visibleToParents ? audienceLabel(guest.audienceFamilyIds, names) : 'Only you'}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => onWrite(guest)}
                    aria-label={`Edit log for ${guest.name}`}
                    className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-[#3F8570] sm:min-h-0 sm:min-w-0"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(guest)}
                    aria-label={`Delete log for ${guest.name}`}
                    className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600 sm:min-h-0 sm:min-w-0"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              }
            />
          ))}
        </div>
      )}

      <Modal
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title="Delete this guest log?"
        description={confirming ? `${confirming.name} · ${fmtDate(confirming.date)}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              Keep it
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void doDelete()}>
              Delete log
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          This removes the log, its photos and any incident report. The guest's times and price stay. It cannot be undone.
        </p>
      </Modal>
    </section>
  )
}
