import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Lock, Paperclip, X } from 'lucide-react'
import { Button, Field, Input, Modal, Select, Textarea } from './ui'
import FileUploader from './FileUploader'
import { MOOD_OPTIONS } from '../data/moods'
import { useStore } from '../store/useStore'
import { guestLogPayload, guestViewers, incidentErrors, type GuestLogForm, type IncidentForm } from '../lib/guests'
import { guestLogOnFile } from '../lib/guestSave'
import { bytes, cx, fmtDate, nowISO, nowTime } from '../lib/helpers'
import { removeDocumentFile } from '../lib/storage'
import type { GuestDay, Incident, UploadedFileMeta } from '../types'

/** Photos and PDFs only, as on children's reports. */
const ATTACHMENT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.heic'

const discardFile = (storagePath: string) => {
  void removeDocumentFile(storagePath).catch(() => {
    /* an orphaned object is harmless: no log lists it, so no family can read it */
  })
}

const newIncident = (): IncidentForm => ({
  time: nowTime(),
  location: '',
  description: '',
  injury: '',
  firstAid: '',
  witnessedBy: '',
  parentNotified: '',
})

const detailsOf = (incident: Incident): IncidentForm => ({
  time: incident.time,
  location: incident.location,
  description: incident.description,
  injury: incident.injury,
  firstAid: incident.firstAid,
  witnessedBy: incident.witnessedBy,
  parentNotified: incident.parentNotified,
})

/**
 * Writes or edits one guest's daily log. The log follows the guest's own
 * sharing choice; the incident is saved apart and only the owner ever sees it.
 * Starts from what is on file when it opens, so mount it per guest (`key`).
 */
export default function GuestLogEditor({ guest, onClose }: { guest: GuestDay; onClose: () => void }) {
  const families = useStore((s) => s.families)
  const saveGuestLog = useStore((s) => s.saveGuestLog)
  const pushToast = useStore((s) => s.pushToast)

  const [onFile] = useState(() => useStore.getState().guestLogs.find((l) => l.guestId === guest.id))
  const [incidentOnFile] = useState(
    () => useStore.getState().guestPrivate.find((p) => p.guestId === guest.id)?.incident ?? null,
  )
  /** What this form was written from, sharing included. The save is refused if any of it has changed. */
  const [expected] = useState(() => guestLogOnFile(guest, onFile, incidentOnFile))
  const [form, setForm] = useState<GuestLogForm>({
    meals: onFile?.meals ?? '',
    naps: onFile?.naps ?? '',
    potty: onFile?.potty ?? '',
    mood: onFile?.mood ?? '',
    activities: onFile?.activities.join('\n') ?? '',
    notes: onFile?.notes ?? '',
    attachments: onFile?.attachments ?? [],
  })
  const [incident, setIncident] = useState<IncidentForm | null>(incidentOnFile && detailsOf(incidentOnFile))
  const [tried, setTried] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  /** Files uploaded while this form has been open, which nothing on file lists yet. */
  const staged = useRef(new Set<string>())
  /** The form is gone: an upload that finishes now has nowhere to go. */
  const closed = useRef(false)
  /** The connection dropped mid-save, so it may have landed: from then on no staged file is deleted. */
  const unsure = useRef(false)

  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
    }
  }, [])

  const payload = guestLogPayload(form)
  const missing = incident ? incidentErrors(incident) : {}
  const shown = tried ? missing : {}
  const nothing = payload === null && incident === null
  const isEdit = onFile !== undefined || incidentOnFile !== null

  const names = new Map(families.map((f) => [f.id, f.name]))
  const viewers = guestViewers(expected.visible, expected.audience, names)
  const seenBy = viewers === 'Only you' ? null : viewers

  const set = (key: Exclude<keyof GuestLogForm, 'attachments'>) => (e: { target: { value: string } }) => {
    const { value } = e.target
    setForm((f) => ({ ...f, [key]: value }))
  }
  const setDetail = (key: keyof IncidentForm) => (e: { target: { value: string } }) => {
    const { value } = e.target
    setIncident((i) => (i ? { ...i, [key]: value } : i))
  }

  const close = () => {
    // A save on its way may list these photos: neither close nor delete under it.
    if (saving) return
    closed.current = true
    if (!unsure.current) staged.current.forEach(discardFile)
    onClose()
  }

  const onUploaded = (meta: UploadedFileMeta) => {
    if (closed.current) {
      discardFile(meta.storagePath)
      return
    }
    staged.current.add(meta.storagePath)
    setForm((f) => ({
      ...f,
      attachments: [...f.attachments, { storagePath: meta.storagePath, fileName: meta.fileName, size: meta.size }],
    }))
  }

  const incidentToSave = (): Incident | null => {
    if (!incident) return null
    const details: IncidentForm = {
      time: incident.time,
      location: incident.location.trim(),
      description: incident.description.trim(),
      injury: incident.injury.trim(),
      firstAid: incident.firstAid.trim(),
      witnessedBy: incident.witnessedBy.trim(),
      parentNotified: incident.parentNotified.trim(),
    }
    const unchanged =
      incidentOnFile !== null && JSON.stringify(details) === JSON.stringify(detailsOf(incidentOnFile))
    return { ...details, recordedAt: unchanged ? incidentOnFile.recordedAt : nowISO() }
  }

  const save = async () => {
    setTried(true)
    if (uploading || saving || nothing || Object.keys(missing).length > 0) return
    setSaving(true)
    const saved = await saveGuestLog({ guestId: guest.id, log: payload, incident: incidentToSave(), expected })
    setSaving(false)
    if (saved !== 'saved') {
      if (saved === 'unsure') unsure.current = true
      return
    }
    // Whatever the saved log does not list is no longer needed: files she took off, and any left over here.
    const kept = new Set((payload?.attachments ?? []).map((a) => a.storagePath))
    const before = (onFile?.attachments ?? []).map((a) => a.storagePath)
    for (const path of new Set([...before, ...staged.current])) if (!kept.has(path)) discardFile(path)
    closed.current = true
    pushToast({ title: isEdit ? 'Guest log updated' : 'Guest log saved', description: `${guest.name} · ${fmtDate(guest.date, 'EEEE, MMM d')}` })
    onClose()
  }

  return (
    <Modal
      open
      wide
      onClose={close}
      title={`Daily log — ${guest.name}`}
      description={`${fmtDate(guest.date, 'EEEE, MMMM d')} · ${seenBy === null ? 'only you can see it' : `shared with: ${seenBy}`}`}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={uploading || saving}>
            {uploading ? 'Waiting for the upload…' : saving ? 'Saving…' : 'Save log'}
          </Button>
        </>
      }
    >
      {/* Off while saving, the uploader too: anything added now would be lost when the form closes. */}
      <fieldset disabled={saving} className={cx('min-w-0 space-y-4', saving && 'pointer-events-none opacity-60')}>
        <Field label="Meals">
          <Textarea rows={2} value={form.meals} onChange={set('meals')} placeholder="Lunch: chicken and rice (most of it)" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Naps">
            <Input value={form.naps} onChange={set('naps')} placeholder="12:45–2:30 PM" />
          </Field>
          <Field label="Diapers / potty">
            <Input value={form.potty} onChange={set('potty')} />
          </Field>
          <Field label="Mood">
            <Select value={form.mood} onChange={set('mood')}>
              <option value="">Not noted</option>
              {MOOD_OPTIONS.map((m) => (
                <option key={m}>{m}</option>
              ))}
              {form.mood !== '' && !MOOD_OPTIONS.includes(form.mood) && <option>{form.mood}</option>}
            </Select>
          </Field>
          <Field label="Activities" hint="One per line.">
            <Textarea rows={3} value={form.activities} onChange={set('activities')} />
          </Field>
        </div>
        <Field label="Note">
          <Textarea rows={3} value={form.notes} onChange={set('notes')} />
        </Field>

        {/* A div, not <Field>: Field is a <label>, and a tap on a label fires its first button — here, a remove. */}
        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-700">Photos &amp; files (optional)</p>
          <p className="mb-2 text-xs text-slate-500">
            {seenBy === null
              ? 'Only you can see these, unless you share this guest later.'
              : `Everyone this guest is shared with can see these: ${seenBy}.`}
          </p>
          {form.attachments.length > 0 && (
            <ul className="mb-3 space-y-2">
              {form.attachments.map((a) => (
                <li key={a.storagePath} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                  <Paperclip size={16} className="shrink-0 text-slate-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">{a.fileName}</p>
                    <p className="text-xs text-slate-500">{bytes(a.size)}</p>
                  </div>
                  <button
                    type="button"
                    // The stored file goes only once a save no longer lists it.
                    onClick={() => setForm((f) => ({ ...f, attachments: f.attachments.filter((x) => x.storagePath !== a.storagePath) }))}
                    className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 sm:min-h-0 sm:min-w-0"
                    aria-label={`Remove ${a.fileName}`}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <FileUploader
            prefix="admin"
            accept={ATTACHMENT_ACCEPT}
            label="Add photos or a PDF"
            onUploaded={onUploaded}
            onError={(message) => pushToast({ tone: 'error', title: 'That file was not uploaded', description: message })}
            onBusyChange={setUploading}
          />
        </div>

        {incident ? (
          <div className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-display text-sm font-bold text-rose-800">
                <AlertTriangle size={16} /> Incident / injury report
              </p>
              <Button type="button" size="sm" variant="ghost" onClick={() => setIncident(null)}>
                <X size={14} /> Remove incident
              </Button>
            </div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
              <Lock size={12} /> Only you see this. No family is shown it, even if you share the guest.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Time" error={shown.time}>
                <Input type="time" value={incident.time} onChange={setDetail('time')} invalid={Boolean(shown.time)} />
              </Field>
              <Field label="Where it happened" error={shown.location}>
                <Input value={incident.location} onChange={setDetail('location')} invalid={Boolean(shown.location)} />
              </Field>
            </div>
            <Field label="What happened" error={shown.description}>
              <Textarea rows={3} value={incident.description} onChange={setDetail('description')} invalid={Boolean(shown.description)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Injury and body part" hint="Leave blank if nobody was hurt.">
                <Input value={incident.injury} onChange={setDetail('injury')} />
              </Field>
              <Field label="First aid given">
                <Input value={incident.firstAid} onChange={setDetail('firstAid')} />
              </Field>
              <Field label="Witnessed by">
                <Input value={incident.witnessedBy} onChange={setDetail('witnessedBy')} />
              </Field>
              <Field label="Guest's parent told" error={shown.parentNotified} hint="How and when.">
                <Input value={incident.parentNotified} onChange={setDetail('parentNotified')} invalid={Boolean(shown.parentNotified)} />
              </Field>
            </div>
          </div>
        ) : (
          <Button type="button" variant="outline" onClick={() => setIncident(newIncident())}>
            <AlertTriangle size={16} /> Record an incident or injury
          </Button>
        )}

        {tried && nothing && (
          <p className="text-sm font-medium text-rose-600" role="alert">
            {isEdit ? 'Everything is blank. To remove this log, close this and use Delete.' : 'Fill in at least one section before saving.'}
          </p>
        )}
      </fieldset>
    </Modal>
  )
}
