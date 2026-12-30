import { useId, useMemo, useState } from 'react'
import { Lock } from 'lucide-react'
import { Button, Field, Input, Modal, Select, Textarea } from './ui'
import FamilyAudiencePicker, { type AudienceChoice } from './FamilyAudiencePicker'
import { PAYMENT_METHODS } from './InvoiceView'
import { useStore } from '../store/useStore'
import { fmtDate, fmtTime, money, nowTime, todayISO, uid } from '../lib/helpers'
import { normalizeAudience } from '../lib/documentAudience'
import {
  describeGuestCorrection,
  guestProblem,
  guestProblemMessage,
  guestTimesMoved,
  parsePrice,
  type GuestProblem,
} from '../lib/guests'
import { isEnrolled } from '../lib/schedule'
import type { GuestDay } from '../types'

export interface GuestEditorProps {
  /** The entry to edit, or null to add a new guest. */
  guest: GuestDay | null
  /** The day a new guest starts on, yyyy-MM-dd. */
  date: string
  onClose: () => void
}

/** Missing-so-far problems wait until she tries to save; wrong ones show at once. */
const QUIET_PROBLEMS: readonly GuestProblem[] = ['no-name', 'no-date', 'bad-time']

/**
 * The owner's form for one guest (drop-in) day: add or edit. Starts from the
 * entry on file when it opened, so mount it per entry (`key`). Everything in
 * the "Private" box and the price is stored apart from the entry itself and
 * never reaches a family, whoever she shares it with.
 */
export default function GuestEditor({ guest, date, onClose }: GuestEditorProps) {
  const families = useStore((s) => s.families)
  const children = useStore((s) => s.children)
  const guestDays = useStore((s) => s.guestDays)
  const guestCorrections = useStore((s) => s.guestCorrections)
  const saveGuest = useStore((s) => s.saveGuest)
  const pushToast = useStore((s) => s.pushToast)
  const namesId = useId()
  const shareId = useId()

  const today = todayISO()
  // What was on file when the form opened.
  const [original] = useState(guest)
  const [details] = useState(() =>
    guest === null ? undefined : useStore.getState().guestPrivate.find((p) => p.guestId === guest.id),
  )
  // Kept for the life of the form, so trying again after a lost answer cannot add the guest twice.
  const [id] = useState(() => guest?.id ?? uid('gst'))
  /** An existing guest whose private details did not load: leave them alone rather than save blanks over them. */
  const detailsMissing = original !== null && details === undefined

  const [name, setName] = useState(original?.name ?? '')
  const [day, setDay] = useState(original?.date ?? date)
  const [checkIn, setCheckIn] = useState(() => original?.checkIn ?? (date === today ? nowTime() : ''))
  const [checkOut, setCheckOut] = useState(original?.checkOut ?? '')
  const [stillHere, setStillHere] = useState(original === null ? date === today : original.checkOut === null)
  const [note, setNote] = useState(original?.note ?? '')
  const [shared, setShared] = useState(original?.visibleToParents ?? false)
  const [audience, setAudience] = useState<AudienceChoice>({
    mode: original?.visibleToParents && original.audienceFamilyIds === null ? 'all' : 'some',
    selected: original?.audienceFamilyIds ?? [],
  })
  const [price, setPrice] = useState(details?.amount == null ? '' : String(details.amount))
  const [paid, setPaid] = useState(details?.paidOn != null)
  const [paidOn, setPaidOn] = useState(details?.paidOn ?? today)
  const [paidMethod, setPaidMethod] = useState<string>(details?.paidMethod || PAYMENT_METHODS[0])
  const [allergies, setAllergies] = useState(details?.allergies ?? '')
  const [emergencyName, setEmergencyName] = useState(details?.emergencyName ?? '')
  const [emergencyPhone, setEmergencyPhone] = useState(details?.emergencyPhone ?? '')
  const [privateNote, setPrivateNote] = useState(details?.privateNote ?? '')
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)

  const isToday = day === today
  const times = { date: day, checkIn, checkOut: (isToday && stillHere) || checkOut === '' ? null : checkOut }

  const problem = guestProblem({ name, ...times }, original, { today, nowHHmm: nowTime() })
  const audienceCheck = normalizeAudience(audience.mode, audience.selected, families.map((f) => f.id))
  const priceCheck = parsePrice(price)
  const amount = priceCheck.ok ? priceCheck.amount : null
  const chargeable = amount !== null && amount > 0
  const moved = original !== null && guestTimesMoved(original, times, reason)
  const strandedReason = original !== null && reason.trim() !== '' && !moved
  const paidDateBad = chargeable && paid && (paidOn === '' || paidOn > today)

  const timesError = problem && (tried || !QUIET_PROBLEMS.includes(problem)) ? problem : null
  const blocked =
    problem !== null || (shared && !audienceCheck.ok) || !priceCheck.ok || paidDateBad || strandedReason

  const familyOptions = useMemo(
    () =>
      families.map((f) => ({
        id: f.id,
        name: f.name,
        enrolled: children.some((c) => c.familyId === f.id && isEnrolled(c.status)),
      })),
    [families, children],
  )
  /** Names used before, so a returning drop-in is spelled the same way. */
  const pastNames = useMemo(() => [...new Set(guestDays.map((g) => g.name))].sort(), [guestDays])
  const history = original === null ? [] : guestCorrections.filter((c) => c.guestId === original.id)

  const changeDay = (value: string) => {
    setDay(value)
    if (value === today && checkOut === '') setStillHere(true)
  }

  const close = () => {
    if (!saving) onClose()
  }

  const save = async () => {
    setTried(true)
    if (blocked || saving) return
    setSaving(true)
    const saved = await saveGuest({
      id,
      expectedVersion: original?.version ?? null,
      guest: {
        name: name.trim(),
        ...times,
        note: note.trim(),
        visible: shared,
        audience: shared && audienceCheck.ok ? audienceCheck.value : null,
      },
      details: detailsMissing
        ? null
        : {
            allergies: allergies.trim(),
            emergencyName: emergencyName.trim(),
            emergencyPhone: emergencyPhone.trim(),
            privateNote: privateNote.trim(),
            amount,
            paidOn: chargeable && paid ? paidOn : null,
            paidMethod: chargeable && paid ? paidMethod : '',
          },
      reason: reason.trim(),
    })
    setSaving(false)
    if (!saved) return
    pushToast({ title: original === null ? 'Guest added' : 'Guest updated', description: `${name.trim()} · ${fmtDate(day, 'EEEE, MMM d')}` })
    onClose()
  }

  return (
    <Modal
      open
      wide
      onClose={close}
      title={original === null ? 'Add a guest' : `Edit guest — ${original.name}`}
      description="A drop-in who is not enrolled. They are not linked to any family."
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? 'Saving…' : original === null ? 'Add guest' : 'Save changes'}
          </Button>
        </>
      }
    >
      {/* Off while saving: anything typed now would be lost when the form closes. */}
      <fieldset disabled={saving} className="min-w-0 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Guest's name" error={timesError === 'no-name' ? guestProblemMessage('no-name') : undefined}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              list={namesId}
              maxLength={80}
              autoComplete="off"
              invalid={timesError === 'no-name'}
            />
            <datalist id={namesId}>
              {pastNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
          <Field label="Day">
            <Input type="date" value={day} max={today} onChange={(e) => changeDay(e.target.value)} />
          </Field>
        </div>

        <div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="In" className="w-32">
              <Input type="time" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
            </Field>
            <Field label="Out" className="w-32">
              <Input
                type="time"
                value={isToday && stillHere ? '' : checkOut}
                disabled={isToday && stillHere}
                onChange={(e) => {
                  setCheckOut(e.target.value)
                  setStillHere(isToday && e.target.value === '')
                }}
              />
            </Field>
            {isToday && (
              <label className="flex min-h-[2.75rem] items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[#3F8570]"
                  checked={stillHere}
                  onChange={(e) => {
                    setStillHere(e.target.checked)
                    setCheckOut(e.target.checked ? '' : checkOut || nowTime())
                  }}
                />
                Still here
              </label>
            )}
          </div>
          {timesError && timesError !== 'no-name' && (
            <p className="mt-2 text-xs font-medium text-rose-600" role="alert">
              {guestProblemMessage(timesError)}
            </p>
          )}
        </div>

        <Field label="Note" hint="Optional. Any family you share this guest with can read it.">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </Field>

        <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-semibold text-slate-700">Sharing</legend>
          <div className="flex flex-wrap gap-2">
            {(
              [
                [false, 'Only me'],
                [true, 'Share with families'],
              ] as const
            ).map(([value, label]) => (
              <label
                key={label}
                className="flex cursor-pointer items-center gap-2 rounded-2xl bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800"
              >
                <input
                  type="radio"
                  name={shareId}
                  checked={shared === value}
                  onChange={() => setShared(value)}
                  className="h-4 w-4 accent-[#3F8570]"
                />
                {label}
              </label>
            ))}
          </div>
          {shared ? (
            <>
              <FamilyAudiencePicker
                families={familyOptions}
                mode={audience.mode}
                selected={audience.selected}
                onChange={setAudience}
              />
              {!audienceCheck.ok && (
                <p className="text-xs font-medium text-rose-600" role="alert">
                  Choose at least one family, or pick Every family.
                </p>
              )}
              <p className="text-xs text-slate-500">
                They can see the name, day, times, note and daily log. They never see the price, an incident or anything in the
                private box.
              </p>
            </>
          ) : (
            <p className="text-xs text-slate-500">No family can see this guest.</p>
          )}
        </fieldset>

        {detailsMissing ? (
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900" role="status">
            This guest's price and private details have not loaded. Reload the page to change them. Anything you save now
            leaves them as they are.
          </p>
        ) : (
          <>
            <fieldset className="rounded-2xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-700">Price (only you see this)</legend>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Price for this day" className="w-40">
                  <Input
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    inputMode="decimal"
                    placeholder="$"
                    invalid={!priceCheck.ok}
                  />
                </Field>
                <label className="flex min-h-[2.75rem] items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[#3F8570]"
                    checked={chargeable && paid}
                    disabled={!chargeable}
                    onChange={(e) => setPaid(e.target.checked)}
                  />
                  Paid
                </label>
                {chargeable && paid && (
                  <>
                    <Field label="How" className="w-44">
                      <Select value={paidMethod} onChange={(e) => setPaidMethod(e.target.value)}>
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Paid on" className="w-44">
                      <Input type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} />
                    </Field>
                  </>
                )}
              </div>
              {!priceCheck.ok || paidDateBad ? (
                <p className="mt-2 text-xs font-medium text-rose-600" role="alert">
                  {!priceCheck.ok ? 'Enter the price as dollars and cents, like 55 or 55.50.' : 'Pick the day it was paid, today or earlier.'}
                </p>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  Leave it blank if you have not decided yet. Type 0 if there is no charge.
                </p>
              )}
              {details?.paidOn != null && chargeable && paid && amount !== details.amount && (
                <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-900" role="status">
                  This was marked paid at {money(details.amount)}. Saving marks the whole {money(amount)} as paid. If you are
                  still owed the difference, untick Paid.
                </p>
              )}
            </fieldset>

            <fieldset className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <legend className="inline-flex items-center gap-1.5 px-1 text-sm font-semibold text-slate-700">
                <Lock size={13} /> Private (only you see this)
              </legend>
              <Field label="Allergies">
                <Input value={allergies} onChange={(e) => setAllergies(e.target.value)} maxLength={300} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Emergency contact">
                  <Input value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} maxLength={80} autoComplete="off" />
                </Field>
                <Field label="Their phone">
                  <Input type="tel" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} maxLength={40} autoComplete="off" />
                </Field>
              </div>
              <Field label="Private note">
                <Textarea rows={2} value={privateNote} onChange={(e) => setPrivateNote(e.target.value)} maxLength={500} />
              </Field>
            </fieldset>
          </>
        )}

        {original !== null && (
          <Field
            label="Why the time changed"
            error={strandedReason ? 'This is saved with a time change. Change a time above, or clear this.' : undefined}
            hint="Optional, and only you see it."
          >
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          </Field>
        )}

        {history.length > 0 && (
          <section>
            <h4 className="font-display text-sm font-bold text-slate-800">Corrected before</h4>
            <ul className="mt-2 space-y-2 text-sm text-slate-600">
              {history.map((c) => (
                <li key={c.id} className="rounded-xl border border-slate-100 p-2.5">
                  <span className="block text-xs text-slate-400">{fmtDate(c.correctedAt, 'MMM d, h:mm a')}</span>
                  {describeGuestCorrection(c, fmtTime, (iso) => fmtDate(iso, 'MMM d'))}
                  {c.reason && <span className="block italic text-slate-500">“{c.reason}”</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </fieldset>
    </Modal>
  )
}
