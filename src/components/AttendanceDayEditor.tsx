import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button, Field, Input, Modal, Textarea } from './ui'
import { useStore } from '../store/useStore'
import { fmtDate, fmtTime, nowTime, todayISO, uid } from '../lib/helpers'
import { canSaveDay, diffDay, problemMessage, summarizeDay, type Problem, type VisitDraft, validateVisits } from '../lib/attendanceEdit'
import { correctionsFor, describeCorrectionEnglish } from '../lib/correctionNotices'
import { visitsOn } from '../lib/visits'

export interface AttendanceDayTarget {
  childId: string
  /** The day to correct, yyyy-MM-dd; today or earlier. */
  date: string
  /** A visit whose check-out field should take focus when the editor opens. */
  focusVisitId?: string
}

interface Row {
  id: string
  checkIn: string
  /** HH:mm, or '' for none. */
  checkOut: string
  /** Today only: the child is still here, so there is no check-out yet. */
  stillHere: boolean
}

const hm = (time: string): string => time.slice(0, 5)

/**
 * The owner's editor for one child's one day: change either time, add or remove
 * a visit, or clear a day to absent / no record. Every change is kept as her
 * private correction record (families only see the corrected times, never that
 * they were changed), and the preview says exactly what will change. Mount it
 * per target (`key`) so it starts from the day on file.
 */
export default function AttendanceDayEditor({ target, onClose }: { target: AttendanceDayTarget; onClose: () => void }) {
  const { childId, date, focusVisitId } = target
  const child = useStore((s) => s.children.find((c) => c.id === childId))
  const attendance = useStore((s) => s.attendance)
  const attendanceVisits = useStore((s) => s.attendanceVisits)
  const attendanceCorrections = useStore((s) => s.attendanceCorrections)
  const correctAttendanceDay = useStore((s) => s.correctAttendanceDay)
  const pushToast = useStore((s) => s.pushToast)

  const today = todayISO()
  const isToday = date === today
  const record = attendance.find((a) => a.childId === childId && a.date === date)

  // What was on file when the editor opened; everything below is edited from it.
  const [onFile] = useState<VisitDraft[]>(() =>
    visitsOn(attendanceVisits, childId, date).map((v) => ({
      id: v.id,
      checkIn: hm(v.checkIn),
      checkOut: v.checkOut === null ? null : hm(v.checkOut),
    })),
  )
  const [originalNote] = useState(record?.note ?? '')
  const [originalStatus] = useState(record?.status ?? null)
  const [rows, setRows] = useState<Row[]>(() =>
    onFile.map((v) => ({ id: v.id, checkIn: v.checkIn, checkOut: v.checkOut ?? '', stillHere: isToday && v.checkOut === null })),
  )
  const [whenNone, setWhenNone] = useState<'absent' | 'expected' | null>(() =>
    onFile.length > 0 ? null : originalStatus === 'absent' ? 'absent' : 'expected',
  )
  const [note, setNote] = useState(originalNote)
  const [reason, setReason] = useState('')
  const outRefs = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    if (focusVisitId) outRefs.current[focusVisitId]?.focus()
  }, [focusVisitId])

  const update = (id: string, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)))

  const drafts: VisitDraft[] = useMemo(
    () =>
      rows.map((row) => ({
        id: row.id,
        checkIn: row.checkIn,
        checkOut: (isToday ? row.stillHere : row.checkOut === '') ? null : row.checkOut,
      })),
    [rows, isToday],
  )

  const problems: Problem[] = useMemo(
    () => validateVisits(drafts, onFile, { date, today, nowHHmm: nowTime() }),
    [drafts, onFile, date, today],
  )
  const generalProblems = problems.filter((p) => p.visitId === null)
  const rowProblems = (id: string) => problems.filter((p) => p.visitId === id)

  const needsChoice = rows.length === 0 && whenNone === null
  const summary = summarizeDay(drafts, whenNone ?? 'expected')
  const changes = useMemo(
    () =>
      problems.length > 0
        ? []
        : diffDay({ visits: onFile, status: originalStatus }, { visits: drafts, status: summary.status }),
    [problems, onFile, originalStatus, drafts, summary.status],
  )
  const noteChanged = note !== originalNote
  const canSave = canSaveDay({
    problemCount: problems.length,
    needsChoice,
    changeCount: changes.length,
    noteChanged,
    reason,
  })
  const strandedNote = changes.length === 0 && reason.trim().length > 0

  const history = correctionsFor(attendanceCorrections, new Set([childId]), date)

  const save = () => {
    if (!canSave) return
    const saved = correctAttendanceDay({ childId, date, visits: drafts, whenNone: whenNone ?? 'expected', note, reason })
    if (saved) {
      pushToast({
        title: 'Times corrected',
        description: changes.length > 0 ? `${child?.name ?? 'The child'}'s times are updated.` : 'The note was saved.',
      })
      onClose()
    }
  }

  const addVisit = () =>
    setRows((current) => [...current, { id: uid('vis'), checkIn: '', checkOut: '', stillHere: false }])

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Edit times — ${child?.name ?? 'Child'}`}
      description={fmtDate(date, 'EEEE, MMMM d')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!canSave}>
            Save correction
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {generalProblems.length > 0 && (
          <ul className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
            {generalProblems.map((p) => (
              <li key={`${p.code}-${p.visitId ?? 'day'}`}>{problemMessage(p.code)}</li>
            ))}
          </ul>
        )}

        <div className="space-y-3">
          {rows.length === 0 && (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">No visits on this day.</p>
          )}
          {rows.map((row, index) => {
            const mine = rowProblems(row.id)
            return (
              <div key={row.id} className="rounded-2xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <span className="pb-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">Visit {index + 1}</span>
                  <Field label="In" className="w-32">
                    <Input
                      type="time"
                      value={row.checkIn}
                      invalid={mine.length > 0}
                      onChange={(e) => update(row.id, { checkIn: e.target.value })}
                    />
                  </Field>
                  <Field label="Out" className="w-32">
                    <Input
                      type="time"
                      ref={(el) => {
                        outRefs.current[row.id] = el
                      }}
                      value={row.checkOut}
                      disabled={isToday && row.stillHere}
                      invalid={mine.length > 0}
                      onChange={(e) => update(row.id, { checkOut: e.target.value, stillHere: isToday && e.target.value === '' })}
                    />
                  </Field>
                  {isToday && (
                    <label className="flex items-center gap-2 pb-2.5 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={row.stillHere}
                        onChange={(e) => update(row.id, { stillHere: e.target.checked, checkOut: e.target.checked ? '' : row.checkOut })}
                      />
                      Still here
                    </label>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    aria-label={`Remove visit ${index + 1}`}
                    onClick={() => setRows((current) => current.filter((r) => r.id !== row.id))}
                  >
                    <Trash2 size={14} /> Remove
                  </Button>
                </div>
                {mine.length > 0 && (
                  <ul className="mt-2 text-xs font-medium text-rose-600">
                    {mine.map((p) => (
                      <li key={p.code}>{problemMessage(p.code)}</li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
          <Button size="sm" variant="outline" onClick={addVisit}>
            <Plus size={14} /> Add a visit
          </Button>
        </div>

        {rows.length === 0 && (
          <fieldset className="rounded-2xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-700">With no visits, this day is…</legend>
            <label className="mt-1 flex items-center gap-2 text-sm text-slate-700">
              <input type="radio" name="when-none" checked={whenNone === 'absent'} onChange={() => setWhenNone('absent')} />
              Absent — they did not come
            </label>
            <label className="mt-1 flex items-center gap-2 text-sm text-slate-700">
              <input type="radio" name="when-none" checked={whenNone === 'expected'} onChange={() => setWhenNone('expected')} />
              No record — leave the day blank
            </label>
            {needsChoice && <p className="mt-2 text-xs font-medium text-rose-600">Choose one before saving.</p>}
          </fieldset>
        )}

        <Field label="Note on this day" hint="Optional. Families see this note on their attendance page.">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </Field>

        <Field
          label="Private note"
          hint={
            strandedNote
              ? 'A private note is saved with a time change. Change a time above, or clear this note to save.'
              : 'Optional. Saved with a time change. Only you see this — families are never shown corrections.'
          }
        >
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>

        <section aria-live="polite" className="rounded-2xl bg-[#3F8570]/5 p-4">
          <h4 className="font-display text-sm font-bold text-[#1F4A3D]">What changed</h4>
          {changes.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {changes.map((change, index) => (
                <li key={`${change.kind}-${change.visitId ?? 'day'}-${index}`}>{describeCorrectionEnglish(change, fmtTime)}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-600">
              {noteChanged && problems.length === 0
                ? 'Only the note changes.'
                : 'Nothing yet — change a time above.'}
            </p>
          )}
        </section>

        {history.length > 0 && (
          <section>
            <h4 className="font-display text-sm font-bold text-slate-800">Corrected before</h4>
            <ul className="mt-2 space-y-2 text-sm text-slate-600">
              {history.map((c) => (
                <li key={c.id} className="rounded-xl border border-slate-100 p-2.5">
                  <span className="block text-xs text-slate-400">{fmtDate(c.correctedAt, 'MMM d, h:mm a')}</span>
                  {describeCorrectionEnglish(c, fmtTime)}
                  {c.reason && <span className="block italic text-slate-500">“{c.reason}”</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  )
}
