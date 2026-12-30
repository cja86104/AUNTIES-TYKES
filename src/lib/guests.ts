/**
 * Guests: drop-in children who are not enrolled (migration 0032). A guest is
 * linked to no family, no child, no schedule and no invoice.
 *
 * Pure and import-free (type imports are erased), like src/lib/visits.ts, so
 * Node's test runner can load it and the api/ functions can share it. The
 * database function `save_guest` enforces the shape again; the "future time"
 * and "open on a past day" rules live only here.
 */
import type { GuestCorrection, GuestDay, GuestLog, GuestLogDraft, GuestPrivate, Incident, LogAttachment } from '../types'

/** When a guest was here. Times are 24h `HH:mm`; null checkOut = still here. */
export interface GuestTimes {
  /** yyyy-MM-dd */
  date: string
  checkIn: string
  checkOut: string | null
}

export type GuestProblem =
  | 'no-name'
  | 'no-date'
  | 'future-date'
  | 'bad-time'
  | 'out-not-after-in'
  | 'future-time'
  | 'open-on-past-day'

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** One day's guests, earliest first. The same name twice is two entries. */
export function guestsOn(guests: readonly GuestDay[], date: string): GuestDay[] {
  return guests
    .filter((guest) => guest.date === date)
    .sort((a, b) => (a.checkIn === b.checkIn ? (a.id < b.id ? -1 : 1) : a.checkIn < b.checkIn ? -1 : 1))
}

/**
 * The first thing wrong with an entry, or null when it can be saved. `before`
 * is what is on file (null for a new guest): when the date and times are
 * untouched they are not judged again, so an old day that was never checked
 * out does not block typing its price.
 */
export function guestProblem(
  draft: GuestTimes & { name: string },
  before: GuestTimes | null,
  ctx: { today: string; nowHHmm: string },
): GuestProblem | null {
  if (draft.name.trim() === '') return 'no-name'
  if (draft.date === '') return 'no-date'
  if (draft.date > ctx.today) return 'future-date'
  if (!TIME_PATTERN.test(draft.checkIn) || (draft.checkOut !== null && !TIME_PATTERN.test(draft.checkOut))) {
    return 'bad-time'
  }
  const untouched =
    before !== null &&
    before.date === draft.date &&
    before.checkIn === draft.checkIn &&
    before.checkOut === draft.checkOut
  if (untouched) return null
  if (draft.checkOut !== null && draft.checkOut <= draft.checkIn) return 'out-not-after-in'
  if (draft.date === ctx.today && (draft.checkIn > ctx.nowHHmm || (draft.checkOut ?? '') > ctx.nowHHmm)) {
    return 'future-time'
  }
  if (draft.checkOut === null && draft.date < ctx.today) return 'open-on-past-day'
  return null
}

/** A plain sentence for the owner for each thing `guestProblem` can refuse. */
export function guestProblemMessage(problem: GuestProblem): string {
  switch (problem) {
    case 'no-name':
      return "Enter the guest's name."
    case 'no-date':
      return 'Pick the day they came.'
    case 'future-date':
      return 'A guest can only be added for today or an earlier day.'
    case 'bad-time':
      return 'Enter each time as hours and minutes.'
    case 'out-not-after-in':
      return 'The check-out has to be later than the check-in.'
    case 'future-time':
      return 'That time has not happened yet today.'
    case 'open-on-past-day':
      return 'A past day cannot have a guest still here. Add a check-out time.'
  }
}

/**
 * Whether a save changes a recorded time, which goes into the owner's private
 * history. Must say the same as `moved` in `save_guest` (0032): checking out
 * for the first time is not a correction unless she gives a reason.
 */
export function guestTimesMoved(before: GuestTimes, after: GuestTimes, reason: string): boolean {
  if (before.date !== after.date || before.checkIn !== after.checkIn) return true
  if (before.checkOut !== null) return before.checkOut !== after.checkOut
  return after.checkOut !== null && reason.trim() !== ''
}

export type PriceCheck = { ok: true; amount: number | null } | { ok: false }

/** Reads a typed price. Blank is null, "no price yet", which is not $0. */
export function parsePrice(text: string): PriceCheck {
  const cleaned = text.trim().replace(/^\$\s*/, '')
  if (cleaned === '') return { ok: true, amount: null }
  // A comma may only separate thousands: "55,50" is refused, never read as $5,550.
  return /^(\d{1,6}|\d{1,3}(,\d{3}))(\.\d{1,2})?$/.test(cleaned)
    ? { ok: true, amount: Number(cleaned.replace(',', '')) }
    : { ok: false }
}

export type GuestPriceState = 'unpriced' | 'free' | 'unpaid' | 'paid'

export function guestPriceState(details: Pick<GuestPrivate, 'amount' | 'paidOn'> | undefined): GuestPriceState {
  if (details === undefined || details.amount === null) return 'unpriced'
  if (details.amount === 0) return 'free'
  return details.paidOn === null ? 'unpaid' : 'paid'
}

export interface GuestMoney {
  charged: number
  paid: number
  owed: number
  /** How many guest days have no price typed. */
  unpriced: number
}

/** Guest totals. Kept apart from family invoices, which need a family. */
export function guestMoney(rows: readonly GuestPrivate[]): GuestMoney {
  let paidCents = 0
  let owedCents = 0
  let unpriced = 0
  for (const row of rows) {
    const state = guestPriceState(row)
    const cents = Math.round((row.amount ?? 0) * 100)
    if (state === 'unpriced') unpriced += 1
    else if (state === 'paid') paidCents += cents
    else owedCents += cents
  }
  return { charged: (paidCents + owedCents) / 100, paid: paidCents / 100, owed: owedCents / 100, unpriced }
}

export interface GuestNeed {
  guest: GuestDay
  need: 'no-check-out' | 'no-price' | 'unpaid'
}

/**
 * Guests who have gone and still need something from the owner, newest day
 * first. Someone here right now is not on it: their day is not finished.
 */
export function guestsNeedingAction(
  guests: readonly GuestDay[],
  rows: readonly GuestPrivate[],
  today: string,
): GuestNeed[] {
  const details = new Map(rows.map((row) => [row.guestId, row]))
  return guests
    .flatMap((guest): GuestNeed[] => {
      if (guest.checkOut === null) return guest.date < today ? [{ guest, need: 'no-check-out' }] : []
      const state = guestPriceState(details.get(guest.id))
      if (state === 'unpriced') return [{ guest, need: 'no-price' }]
      return state === 'unpaid' ? [{ guest, need: 'unpaid' }] : []
    })
    .sort((a, b) =>
      a.guest.date === b.guest.date ? (a.guest.id < b.guest.id ? -1 : 1) : a.guest.date < b.guest.date ? 1 : -1,
    )
}

/**
 * Who can see a guest, with every family named. A count ("3 families") would
 * hide a wrong one, and swapping one family for another would look like no
 * change at all. Families no longer on file see nothing, so they are left out.
 */
export function guestViewers(
  visible: boolean,
  audience: readonly string[] | null,
  names: ReadonlyMap<string, string>,
): string {
  if (!visible) return 'Only you'
  if (audience === null) return 'Every family'
  const known = audience.flatMap((id) => names.get(id) ?? []).sort()
  return known.length === 0 ? 'Only you' : known.join(', ')
}

/** One line of the owner's private history: only what changed. */
export function describeGuestCorrection(
  c: GuestCorrection,
  fmtTime: (hhmm: string) => string,
  fmtDate: (iso: string) => string,
): string {
  const out = (time: string | null): string => (time === null ? 'none' : fmtTime(time))
  const parts: string[] = []
  if (c.beforeDate !== c.afterDate) parts.push(`Day ${fmtDate(c.beforeDate)} → ${fmtDate(c.afterDate)}`)
  if (c.beforeIn !== c.afterIn) parts.push(`In ${fmtTime(c.beforeIn)} → ${fmtTime(c.afterIn)}`)
  if (c.beforeOut !== c.afterOut) parts.push(`Out ${out(c.beforeOut)} → ${out(c.afterOut)}`)
  return parts.join('; ')
}

/* ------------------------------- daily log -------------------------------- */

/** The log form as typed: activities are one per line. */
export interface GuestLogForm {
  meals: string
  naps: string
  potty: string
  mood: string
  activities: string
  notes: string
  attachments: LogAttachment[]
}

/** Blank and a lone "—" both mean "nothing written", as on children's reports. */
function written(value: string): string {
  const text = value.trim()
  return text === '—' ? '' : text
}

/**
 * The part of a log a family may see, or null when none of it was filled in.
 * An incident is deliberately not an argument: it is saved apart, for the owner
 * only, and an incident on its own must not leave a log for families to find.
 */
export function guestLogPayload(form: GuestLogForm): GuestLogDraft | null {
  const log: GuestLogDraft = {
    meals: written(form.meals),
    naps: written(form.naps),
    potty: written(form.potty),
    mood: written(form.mood),
    activities: form.activities.split('\n').map(written).filter((line) => line !== ''),
    notes: written(form.notes),
    attachments: form.attachments,
  }
  const empty =
    [log.meals, log.naps, log.potty, log.mood, log.notes].every((text) => text === '') &&
    log.activities.length === 0 &&
    log.attachments.length === 0
  return empty ? null : log
}

/** The incident details she types; `recordedAt` is stamped on save. */
export type IncidentForm = Omit<Incident, 'recordedAt'>

/** What is still missing from an incident, by field. Same rules as on a child's report. */
export function incidentErrors(incident: IncidentForm): Partial<Record<keyof IncidentForm, string>> {
  const errors: Partial<Record<keyof IncidentForm, string>> = {}
  if (!incident.time) errors.time = 'When did it happen?'
  if (!incident.location.trim()) errors.location = 'Where did it happen?'
  if (!incident.description.trim()) errors.description = 'Describe what happened'
  if (!incident.parentNotified.trim()) errors.parentNotified = 'How and when was the parent told?'
  return errors
}

/* ------------------------------ family side ------------------------------- */

/**
 * The guests one family may see, newest day first. The client side of
 * `family_can_see` in migration 0032, which has already filtered the rows; the
 * two must say the same thing.
 */
export function guestsForFamily(guests: readonly GuestDay[], familyId: string): GuestDay[] {
  if (familyId === '') return []
  return guests
    .filter((g) => g.visibleToParents && (g.audienceFamilyIds === null || g.audienceFamilyIds.includes(familyId)))
    .sort((a, b) => (a.date === b.date ? (a.checkIn < b.checkIn ? -1 : 1) : a.date < b.date ? 1 : -1))
}

/** Shared, or given a log, since the family last looked. Never looked = everything is new. */
export function newGuests(
  guests: readonly GuestDay[],
  logs: readonly GuestLog[],
  seenAt: string | undefined,
): GuestDay[] {
  if (seenAt === undefined) return [...guests]
  return guests.filter(
    (g) => (g.sharedAt ?? '') > seenAt || logs.some((log) => log.guestId === g.id && log.postedAt > seenAt),
  )
}
