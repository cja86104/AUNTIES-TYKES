/**
 * Guests — drop-in children who are not enrolled (migration 0032).
 *
 * One read and three proposals. Like every other tool that changes a record,
 * nothing here writes: the saves live in `../guestExecutors.ts`, behind
 * `api/ai/confirm.ts` and her tap, and go through the same two database
 * functions the console uses (`save_guest`, `save_guest_log`). The rules about
 * times, prices and what a family may see are the console's own, imported from
 * `src/lib/guests.ts`, so Ro and the form refuse the same things.
 *
 * A guest is Only-me unless she says who may see them. Price, allergies,
 * contacts, private notes and incidents are never shown to any family, whoever
 * the guest is shared with.
 */

import { createHash } from 'node:crypto'
import {
  guestPriceState,
  guestProblem,
  guestProblemMessage,
  guestsNeedingAction,
  guestTimesMoved,
  guestViewers,
  parsePrice,
} from '../../../../src/lib/guests.js'
import type { GuestJson, GuestPrivateJson } from '../../../../src/lib/database.types.js'
import type { GuestDay, GuestLog, GuestPrivate, Incident } from '../../../../src/types.js'
import { propose } from '../audit.js'
import { prettyDate, timeInZone } from '../clock.js'
import { uid } from '../ids.js'
import { money, type GuestBrief } from '../projection.js'
import { PAYMENT_METHODS, readMethod } from './billing.js'
import {
  alreadyProposed,
  dbFailure,
  proposed,
  readBoolean,
  readEnum,
  readString,
  rememberProposal,
  schema,
  type ActionPreview,
  type ToolContext,
  type ToolOutcome,
  type ToolSpec,
} from './kit.js'
import { INCIDENT_KEYS, mergeIncident, readIncidentArgs, type IncidentDetails } from './records.js'
import { readRealDate } from './schedules.js'

/** The most guests one lookup returns; the count says when there are more. */
const MAX_LISTED = 40
const MAX_FIELD = 1000

type Detail = { label: string; value: string }

/**
 * The arguments she actually gave. A model often sends null for an optional it
 * is not using; read as a value, that null would un-pay a guest or change who
 * can see them, tucked into a card about something else.
 */
function given(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([, value]) => value !== null && value !== undefined))
}

/** The names in a `clear` list, or a sentence when one is not something that can be cleared. */
function readClear<T extends string>(args: Record<string, unknown>, allowed: readonly T[]): ReadonlySet<T> | string {
  if (args.clear === undefined) return new Set()
  if (!Array.isArray(args.clear)) return 'clear must be a list'
  const names = new Set<T>()
  for (const entry of args.clear as unknown[]) {
    const known = allowed.find((name) => name === entry)
    if (known === undefined) return `clear can hold only: ${allowed.join(', ')}`
    names.add(known)
  }
  return names
}

/* --------------------------------- reading -------------------------------- */

export interface GuestFile {
  day: GuestDay
  details: GuestPrivate
  log: GuestLog | null
}

/** Guests with their private details and logs, or a sentence saying what could not be read. */
async function loadGuests(ctx: ToolContext, id: string | null): Promise<GuestFile[] | string> {
  const { db } = ctx.caller
  const [days, details, logs] = await Promise.all([
    id === null ? db.from('guest_days').select('*') : db.from('guest_days').select('*').eq('id', id),
    id === null ? db.from('guest_private').select('*') : db.from('guest_private').select('*').eq('guest_id', id),
    id === null ? db.from('guest_logs').select('*') : db.from('guest_logs').select('*').eq('guest_id', id),
  ])
  if (days.error !== null) return dbFailure('the guests', days.error).error
  if (details.error !== null) return dbFailure("the guests' details", details.error).error
  if (logs.error !== null) return dbFailure("the guests' logs", logs.error).error

  const files: GuestFile[] = []
  for (const row of days.data) {
    const own = details.data.find((d) => d.guest_id === row.id)
    // Every entry has one, written in the same transaction. Without it, saving
    // would blank an allergy or a price, so nothing may build on a guess.
    if (own === undefined) return `Could not read ${row.name}'s details. Try again in a moment`
    const log = logs.data.find((l) => l.guest_id === row.id)
    files.push({
      day: {
        id: row.id,
        name: row.name,
        date: row.date,
        checkIn: row.check_in.slice(0, 5),
        checkOut: row.check_out === null ? null : row.check_out.slice(0, 5),
        note: row.note,
        visibleToParents: row.visible_to_parents,
        audienceFamilyIds: row.audience_family_ids,
        sharedAt: row.shared_at,
        version: row.version,
      },
      details: {
        guestId: row.id,
        allergies: own.allergies,
        emergencyName: own.emergency_name,
        emergencyPhone: own.emergency_phone,
        privateNote: own.private_note,
        incident: own.incident,
        amount: own.amount,
        paidOn: own.paid_on,
        paidMethod: own.paid_method,
      },
      log:
        log === undefined
          ? null
          : {
              guestId: row.id,
              meals: log.meals,
              naps: log.naps,
              potty: log.potty,
              mood: log.mood,
              activities: log.activities,
              notes: log.notes,
              attachments: log.attachments,
              author: log.author,
              postedAt: log.created_at,
            },
    })
  }
  return files
}

/** Changes when anything a delete would take changes: the entry, its log, photos or incident. */
export function guestFingerprint(file: GuestFile): string {
  return createHash('sha256').update(JSON.stringify([file.day, file.details, file.log])).digest('hex')
}

/** One guest, null when no entry has that id, or a sentence when it could not be read. */
export async function readGuest(ctx: ToolContext, id: string): Promise<GuestFile | null | string> {
  const files = await loadGuests(ctx, id)
  return typeof files === 'string' ? files : (files[0] ?? null)
}

export async function readFamilyNames(ctx: ToolContext): Promise<Map<string, string> | string> {
  const families = await ctx.caller.db.from('families').select('id, name')
  if (families.error !== null) return dbFailure('the families', families.error).error
  return new Map(families.data.map((family) => [family.id, family.name]))
}

/** Counts for Ro's opening picture of the day. */
export async function guestNumbers(
  ctx: ToolContext,
): Promise<{ hereNow: number; needAction: number } | string> {
  const files = await loadGuests(ctx, null)
  if (typeof files === 'string') return files
  return {
    hereNow: files.filter((f) => f.day.date === ctx.today && f.day.checkOut === null).length,
    needAction: guestsNeedingAction(files.map((f) => f.day), files.map((f) => f.details), ctx.today).length,
  }
}

const priceWords = (details: Pick<GuestPrivate, 'amount' | 'paidOn' | 'paidMethod'>): string => {
  const state = guestPriceState(details)
  if (state === 'unpriced') return 'no price yet'
  if (state === 'free') return 'no charge'
  if (state === 'unpaid') return `${money(details.amount ?? 0)}, not paid`
  return `${money(details.amount ?? 0)}, paid ${prettyDate(details.paidOn ?? '')} by ${details.paidMethod || 'an unrecorded method'}`
}

const guestList: ToolSpec = {
  name: 'guest_list',
  tier: 'read',
  description:
    'Drop-in guests: children who are NOT enrolled and belong to no family on file. They ' +
    'are never in attendance_today, roster_list or the invoices, so look here for them. ' +
    'Defaults to today. Pass date for another day, name to search every day by name, or ' +
    'unsettledOnly for every past guest still missing a check-out, a price or a payment. ' +
    '`price` "no price yet" means she has not typed one: say that, never $0. Everything ' +
    'under `private` is for the owner only.',
  parameters: schema({
    date: { type: 'string', description: 'yyyy-MM-dd; defaults to today' },
    name: { type: 'string', description: 'Part of the name; searches every day' },
    unsettledOnly: { type: 'boolean', description: 'Only past guests that still need something, from any day' },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    if (args.date !== undefined && readRealDate(args, 'date') === null) return { ok: false, error: 'date must be a real yyyy-MM-dd' }
    const date = readRealDate(args, 'date')
    const name = readString(args, 'name')?.toLowerCase() ?? null
    const unsettledOnly = readBoolean(args, 'unsettledOnly', false)

    const files = await loadGuests(ctx, null)
    if (typeof files === 'string') return { ok: false, error: files }
    const names = await readFamilyNames(ctx)
    if (typeof names === 'string') return { ok: false, error: names }

    const needs = new Map(
      guestsNeedingAction(files.map((f) => f.day), files.map((f) => f.details), ctx.today).map((n) => [n.guest.id, n.need]),
    )
    const onDate = date ?? (name === null && !unsettledOnly ? ctx.today : null)
    const found = files
      .filter((f) => onDate === null || f.day.date === onDate)
      .filter((f) => name === null || f.day.name.toLowerCase().includes(name))
      .filter((f) => !unsettledOnly || needs.has(f.day.id))
      .sort((a, b) =>
        a.day.date === b.day.date ? (a.day.checkIn < b.day.checkIn ? -1 : 1) : a.day.date < b.day.date ? 1 : -1,
      )

    const guests = found.slice(0, MAX_LISTED).map(
      ({ day, details, log }): GuestBrief => ({
        guestId: day.id,
        name: day.name,
        date: day.date,
        checkIn: day.checkIn,
        checkOut: day.checkOut,
        stillHere: day.date === ctx.today && day.checkOut === null,
        stillNeeds: needs.get(day.id) ?? null,
        note: day.note,
        seenBy: guestViewers(day.visibleToParents, day.audienceFamilyIds, names),
        log: log && {
          meals: log.meals,
          naps: log.naps,
          potty: log.potty,
          mood: log.mood,
          activities: log.activities,
          notes: log.notes,
          attachments: log.attachments.map((a) => a.fileName),
        },
        private: {
          price: priceWords(details),
          allergies: details.allergies,
          emergencyName: details.emergencyName,
          emergencyPhone: details.emergencyPhone,
          note: details.privateNote,
          incident: details.incident,
        },
      }),
    )
    return { ok: true, data: { date: onDate, count: found.length, showing: guests.length, guests } }
  },
}

/* -------------------------------- guest.save ------------------------------ */

const SHARING = ['only_me', 'families', 'every_family'] as const
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** `now` is filled in at her tap, so the time on file is when it happened. */
export const NOW = 'now'
/** What guest_save can empty. */
const SAVE_CLEARS = ['note', 'allergies', 'emergencyName', 'emergencyPhone', 'privateNote', 'price', 'checkOut'] as const

export const atTap = (time: string): string => (time === NOW ? timeInZone() : time)

/** A `HH:mm` or "now"; undefined when not given, null when it is neither. */
function readTime(args: Record<string, unknown>, key: string): string | null | undefined {
  const raw = readString(args, key)
  if (raw === null) return undefined
  const padded = /^\d:\d{2}$/.test(raw) ? `0${raw}` : raw.toLowerCase()
  return padded === NOW || TIME.test(padded) ? padded : null
}

const timeWords = (time: string | null): string =>
  time === null ? 'still here' : time === NOW ? 'now — the time you tap' : time

const guestSave: ToolSpec = {
  name: 'guest_save',
  tier: 'medium',
  description:
    'Add a drop-in guest for a day, or change one: check them out, fix a time, set the ' +
    'price, mark it paid, or choose which families can see them. A guest is a child who is ' +
    'NOT enrolled; for an enrolled child use attendance_set, and to enroll one use family_add. ' +
    'To change a guest, find them with guest_list and pass guestId; whatever you leave out ' +
    'stays as it is. Without guestId a new guest is added, which needs a name. Back later ' +
    'the same day is a second entry. For something happening right now pass "now" as the ' +
    'time. For any other time use ONLY what she tells you: never guess a time, and never ' +
    'make up a price. Prices change, so if she gives none leave it out and mention it has ' +
    'none yet. A new guest is seen by only her unless she says who may see them. Families ' +
    'never see the price, allergies, emergency contact, private note or reason. This does ' +
    'not take effect on its own: it shows her a card and waits for her tap.',
  parameters: schema({
    guestId: { type: 'string', description: 'From guest_list. Leave out to add a new guest' },
    name: { type: 'string' },
    date: { type: 'string', description: 'yyyy-MM-dd, today or earlier; a new guest defaults to today' },
    checkIn: { type: 'string', description: '24-hour HH:mm, or "now"' },
    checkOut: { type: 'string', description: '24-hour HH:mm, or "now". Leave out while they are still here' },
    note: { type: 'string', description: 'A note any family the guest is shared with can read' },
    price: { type: 'number', description: 'Dollars for the day, as she said it. 0 = no charge' },
    paid: { type: 'boolean', description: 'true once she has the money; false to take that back' },
    paidMethod: { type: 'string', enum: [...PAYMENT_METHODS], description: 'How it was paid. Required with paid: true; ask her' },
    paidOn: { type: 'string', description: 'yyyy-MM-dd; defaults to today' },
    sharing: { type: 'string', enum: [...SHARING], description: 'Who can see this guest and their log' },
    familyIds: {
      type: 'array',
      items: { type: 'string' },
      description: 'With sharing "families": the real ids, from family_find or roster_list. Never guess one',
    },
    allergies: { type: 'string', description: 'Private. Replaces what is there' },
    emergencyName: { type: 'string', description: 'Private' },
    emergencyPhone: { type: 'string', description: 'Private' },
    privateNote: { type: 'string', description: 'Private. Replaces what is there' },
    reason: { type: 'string', description: 'Why a recorded time is being corrected. Private, optional' },
    clear: {
      type: 'array',
      items: { type: 'string', enum: [...SAVE_CLEARS] },
      description: 'Things to empty, only when she asks. checkOut = they are still here after all (today only)',
    },
  }),
  execute: async (raw, ctx): Promise<ToolOutcome> => {
    const args = given(raw)
    const stop = (reason: string): ToolOutcome => ({ ok: true, data: { changed: false, reason } })

    const guestId = readString(args, 'guestId')
    const file = guestId === null ? null : await readGuest(ctx, guestId)
    if (typeof file === 'string') return { ok: false, error: file }
    if (guestId !== null && file === null) return stop('No guest has that id. Look them up with guest_list')
    const names = await readFamilyNames(ctx)
    if (typeof names === 'string') return { ok: false, error: names }
    const clear = readClear(args, SAVE_CLEARS)
    if (typeof clear === 'string') return { ok: false, error: clear }

    const name = readString(args, 'name')?.slice(0, 80) ?? file?.day.name
    if (name === undefined) return stop("A new guest needs a name. Ask her for the child's name")

    if (args.date !== undefined && readRealDate(args, 'date') === null) return { ok: false, error: 'date must be a real yyyy-MM-dd' }
    const date = readRealDate(args, 'date') ?? file?.day.date ?? ctx.today
    const givenIn = readTime(args, 'checkIn')
    const givenOut = readTime(args, 'checkOut')
    if (givenIn === null || givenOut === null) return { ok: false, error: 'Times are 24-hour HH:mm, or "now"' }
    if ((givenIn === NOW || givenOut === NOW) && date !== ctx.today) {
      return stop('"now" only works for a guest who is here today. Ask her what time it was')
    }
    const checkIn = givenIn ?? file?.day.checkIn
    if (checkIn === undefined) return stop('A new guest needs the time they came in. Pass "now" if they just arrived, otherwise ask her')
    const checkOut = givenOut ?? (clear.has('checkOut') ? null : (file?.day.checkOut ?? null))

    const before = file === null ? null : { date: file.day.date, checkIn: file.day.checkIn, checkOut: file.day.checkOut }
    const times = { date, checkIn: atTap(checkIn), checkOut: checkOut === null ? null : atTap(checkOut) }
    const problem = guestProblem({ name, ...times }, before, { today: ctx.today, nowHHmm: timeInZone() })
    if (problem !== null) return stop(guestProblemMessage(problem))

    /* price */
    const wasAmount = file?.details.amount ?? null
    let amount = clear.has('price') ? null : wasAmount
    if (args.price !== undefined) {
      const raw = args.price
      const price = typeof raw === 'number' || typeof raw === 'string' ? parsePrice(String(raw)) : { ok: false as const }
      if (!price.ok || price.amount === null) return { ok: false, error: 'The price must be dollars and cents, like 55 or 55.50' }
      amount = price.amount
    }
    let paidOn = file?.details.paidOn ?? null
    let paidMethod = file?.details.paidMethod ?? ''
    if (args.paid !== undefined && typeof args.paid !== 'boolean') return { ok: false, error: 'paid must be true or false' }
    if (args.paid === undefined && (args.paidMethod !== undefined || args.paidOn !== undefined)) {
      return { ok: false, error: 'paidMethod and paidOn only go with paid: true' }
    }
    if (args.paid === undefined && paidOn !== null && amount !== null && amount > 0 && amount !== wasAmount) {
      return stop(
        `This guest is marked paid at ${money(wasAmount ?? 0)}. Ask her whether the whole ${money(amount)} has been paid, ` +
          'then pass paid: true with how it was paid, or paid: false if some is still owed',
      )
    }
    if (args.paid !== undefined) {
      if (args.paid) {
        if (amount === null) return stop('There is no price on this guest yet, so there is nothing to mark paid. Ask her what she charged')
        if (amount === 0) return stop('This guest is marked no charge, so there is nothing to mark paid')
        const method = readMethod(args, 'paidMethod') ?? (paidMethod || null)
        if (method === null) return stop(`Ask her how it was paid: ${PAYMENT_METHODS.join(', ')}`)
        if (args.paidOn !== undefined && readRealDate(args, 'paidOn') === null) return { ok: false, error: 'paidOn must be a real yyyy-MM-dd' }
        paidOn = readRealDate(args, 'paidOn') ?? paidOn ?? ctx.today
        if (paidOn > ctx.today) return stop('A payment cannot be dated in the future')
        paidMethod = method
      } else {
        paidOn = null
        paidMethod = ''
      }
    }
    if (amount === null || amount === 0) {
      paidOn = null
      paidMethod = ''
    }

    /* who can see it */
    let visible = file?.day.visibleToParents ?? false
    let audience = file?.day.audienceFamilyIds ?? null
    const familyIds = Array.isArray(args.familyIds) ? (args.familyIds as unknown[]) : []
    if (args.sharing !== undefined && !SHARING.some((choice) => choice === args.sharing)) {
      return { ok: false, error: `sharing must be one of: ${SHARING.join(', ')}` }
    }
    if (familyIds.length > 0 && args.sharing !== 'families') {
      return { ok: false, error: 'familyIds only go with sharing "families". Nothing was changed' }
    }
    if (args.sharing !== undefined) {
      const sharing = readEnum(args, 'sharing', SHARING, 'only_me')
      visible = sharing !== 'only_me'
      audience = null
      if (sharing === 'families') {
        const ids = [...new Set(familyIds.filter((id): id is string => typeof id === 'string'))]
        if (ids.length === 0) return stop('Sharing with certain families needs their familyIds. Look them up, or ask her which families')
        if (ids.some((id) => !names.has(id))) return stop('One of those familyIds is not a family on file. Look it up; do not guess')
        audience = ids
      }
    } else if (visible && audience !== null) {
      // Families since removed drop out. If none is left nobody can see the
      // guest any more, so it is saved, and shown on the card, as Only you.
      audience = audience.filter((id) => names.has(id))
      if (audience.length === 0) {
        visible = false
        audience = null
      }
    }

    const text = (key: (typeof SAVE_CLEARS)[number], current: string | undefined, max: number): string =>
      readString(args, key)?.slice(0, max) ?? (clear.has(key) ? '' : (current ?? ''))
    const guest: GuestJson = { name, date, checkIn, checkOut, note: text('note', file?.day.note, 200), visible, audience }
    const details: GuestPrivateJson = {
      allergies: text('allergies', file?.details.allergies, 300),
      emergencyName: text('emergencyName', file?.details.emergencyName, 80),
      emergencyPhone: text('emergencyPhone', file?.details.emergencyPhone, 40),
      privateNote: text('privateNote', file?.details.privateNote, 500),
      amount,
      paidOn,
      paidMethod,
    }
    // A reason is kept only with a corrected time; the database refuses a stray one.
    const said = readString(args, 'reason')?.slice(0, 300) ?? ''
    const moved = before !== null && guestTimesMoved(before, times, said)
    const reason = moved ? said : ''

    /* the card: everything for a new guest, only what changes for one on file */
    const rows: { label: string; now: string; was: string | null }[] = [
      { label: 'Name', now: name, was: file?.day.name ?? null },
      { label: 'Day', now: date === ctx.today ? `Today, ${prettyDate(date)}` : prettyDate(date), was: file && (file.day.date === ctx.today ? `Today, ${prettyDate(file.day.date)}` : prettyDate(file.day.date)) },
      { label: 'In', now: timeWords(checkIn), was: file && timeWords(file.day.checkIn) },
      { label: 'Out', now: timeWords(checkOut), was: file && timeWords(file.day.checkOut) },
      { label: 'Price', now: priceWords(details), was: file && priceWords(file.details) },
      { label: 'Note families can read', now: guest.note, was: file && file.day.note },
      { label: 'Allergies (private)', now: details.allergies, was: file && file.details.allergies },
      { label: 'Emergency contact (private)', now: details.emergencyName, was: file && file.details.emergencyName },
      { label: 'Emergency phone (private)', now: details.emergencyPhone, was: file && file.details.emergencyPhone },
      { label: 'Private note', now: details.privateNote, was: file && file.details.privateNote },
    ]
    const viewers = guestViewers(visible, audience, names)
    const wasViewers = file && guestViewers(file.day.visibleToParents, file.day.audienceFamilyIds, names)
    const changed = rows.filter((row) => (row.was === null ? row.now !== '' : row.now !== row.was))
    const sharingChanged =
      file !== null &&
      (visible !== file.day.visibleToParents ||
        JSON.stringify([...(audience ?? ['*'])].sort()) !== JSON.stringify([...(file.day.audienceFamilyIds ?? ['*'])].sort()))
    if (file !== null && changed.length === 0 && !sharingChanged) return stop('That is already how it is on file, so nothing would change. To empty something, name it in clear')

    const detail: Detail[] = file === null ? [] : [{ label: 'Guest', value: `${file.day.name}, ${prettyDate(file.day.date)}` }]
    for (const row of changed) {
      detail.push({ label: row.label, value: row.was === null ? row.now : `${row.was || 'blank'} → ${row.now || 'blank'}` })
    }
    detail.push({
      label: 'Who can see it',
      value: sharingChanged ? `${wasViewers ?? ''} → ${viewers}` : viewers,
    })
    if (visible && (file === null || sharingChanged)) {
      detail.push({ label: 'They will see', value: 'The name, day, times, note and daily log. Never the price or anything private.' })
    }
    if (moved) detail.push({ label: 'Kept privately', value: reason === '' ? 'The old and new times, for you only.' : `The old and new times, and your reason: ${reason}` })

    const payload = { guestId, expectedVersion: file?.day.version ?? null, guest, details, reason }
    const key = `guest.save:${JSON.stringify(payload)}`
    const seen = alreadyProposed(ctx, key)
    if (seen !== undefined) return proposed(seen)

    const logged = await propose(ctx, {
      instruction: ctx.instruction,
      tool: 'guest.save',
      riskTier: 'medium',
      // A new guest's id is fixed now, so approving can never add them twice.
      arguments: { ...payload, id: guestId ?? uid('gst') },
      subject: { childLabel: name, targets: guestId === null ? [] : [guestId] },
      model: ctx.model,
    })
    if (!logged.ok) return { ok: false, error: logged.error }

    const leaving = file !== null && file.day.checkOut === null && checkOut !== null && changed.length === 1
    const preview: ActionPreview = {
      id: logged.value,
      kind: 'guest.save',
      title: file === null ? 'Add a guest' : leaving ? 'Check a guest out' : 'Change a guest',
      summary: `${name} — ${date === ctx.today ? 'today' : prettyDate(date)}`,
      detail,
      confirmLabel: file === null ? 'Add the guest' : leaving ? 'Check them out' : 'Save the changes',
    }
    rememberProposal(ctx, key, preview)
    return proposed(preview)
  },
}

/* ------------------------------ guest.log.write ---------------------------- */

export const GUEST_LOG_FIELDS = ['meals', 'naps', 'potty', 'mood', 'notes'] as const
const LOG_LABELS: Record<(typeof GUEST_LOG_FIELDS)[number], string> = {
  meals: 'Meals',
  naps: 'Naps',
  potty: 'Diapers / potty',
  mood: 'Mood',
  notes: 'Note',
}
/** What guest_log_write can empty. */
const LOG_CLEARS = [...GUEST_LOG_FIELDS, 'activities'] as const

const INCIDENT_LABELS: Record<keyof IncidentDetails, string> = {
  time: 'Incident time',
  location: 'Where it happened',
  description: 'What happened',
  injury: 'Injury',
  firstAid: 'First aid given',
  witnessedBy: 'Witnessed by',
  parentNotified: "Guest's parent told",
}

/** The parts of a guest's log a card was written from; only the parts it touches. */
export interface GuestLogSeen {
  visible?: boolean
  audience?: string[] | null
  fields: Record<string, string>
  activities?: string[]
  incident?: Incident | null
}

const guestLogWrite: ToolSpec = {
  name: 'guest_log_write',
  tier: 'low',
  description:
    "Write or update a drop-in guest's daily log, or their incident / injury report. Find " +
    'the guest with guest_list first (add them with guest_save if they are not there yet). ' +
    'Anything you leave out keeps its current value. Fill in only what the owner told you: ' +
    'never invent a meal, a nap, a mood or an activity. The log is seen by whoever the guest ' +
    'is shared with. An incident is seen by ONLY the owner, always, so never put one in the ' +
    'note or another part of the log. Photos are added from the Daily logs page. This does ' +
    'not save on its own; she sees it and taps.',
  parameters: schema(
    {
      guestId: { type: 'string', description: 'From guest_list' },
      meals: { type: 'string' },
      naps: { type: 'string' },
      potty: { type: 'string' },
      mood: { type: 'string' },
      notes: { type: 'string' },
      activities: { type: 'array', items: { type: 'string' }, description: 'Replaces the existing list' },
      incident: {
        type: 'object',
        description:
          'Merged into any incident already there. A new one needs time, location, description ' +
          'and parentNotified; ask her for any she has not given rather than guessing.',
        properties: {
          time: { type: 'string', description: 'HH:mm, 24-hour' },
          location: { type: 'string' },
          description: { type: 'string', description: 'What happened' },
          injury: { type: 'string', description: 'Omit if nobody was hurt' },
          firstAid: { type: 'string' },
          witnessedBy: { type: 'string' },
          parentNotified: { type: 'string', description: "How and when the guest's parent was told" },
        },
        additionalProperties: false,
      },
      removeIncident: { type: 'boolean', description: 'Take the incident report away' },
      clear: {
        type: 'array',
        items: { type: 'string', enum: [...LOG_CLEARS] },
        description: 'Parts of the log to empty, only when she asks',
      },
    },
    ['guestId'],
  ),
  execute: async (raw, ctx): Promise<ToolOutcome> => {
    const args = given(raw)
    const stop = (reason: string): ToolOutcome => ({ ok: true, data: { written: false, reason } })
    const guestId = readString(args, 'guestId')
    if (guestId === null) return { ok: false, error: 'Which guest? Give the guestId from guest_list' }
    const file = await readGuest(ctx, guestId)
    if (typeof file === 'string') return { ok: false, error: file }
    if (file === null) return stop('No guest has that id. Look them up with guest_list')
    const names = await readFamilyNames(ctx)
    if (typeof names === 'string') return { ok: false, error: names }

    const clear = readClear(args, LOG_CLEARS)
    if (typeof clear === 'string') return { ok: false, error: clear }
    const fields: Partial<Record<(typeof GUEST_LOG_FIELDS)[number], string>> = {}
    for (const field of GUEST_LOG_FIELDS) {
      const value = readString(args, field)
      if (value !== null) fields[field] = value.slice(0, MAX_FIELD)
      else if (clear.has(field)) fields[field] = ''
    }
    const activities = Array.isArray(args.activities)
      ? args.activities.filter((entry): entry is string => typeof entry === 'string').slice(0, 20)
      : clear.has('activities')
        ? []
        : null
    const incident = readIncidentArgs(args.incident)
    const removeIncident = readBoolean(args, 'removeIncident', false)
    if (removeIncident && incident !== null) return { ok: false, error: 'Either change the incident or remove it, not both' }
    if (Object.keys(fields).length === 0 && activities === null && incident === null && !removeIncident) {
      return { ok: false, error: 'Nothing to write. Give at least one part of the log' }
    }
    if (removeIncident && file.details.incident === null) return stop('That guest has no incident report to remove')

    const detail: Detail[] = [{ label: 'Guest', value: `${file.day.name}, ${prettyDate(file.day.date)}` }]
    for (const field of GUEST_LOG_FIELDS) {
      const value = fields[field]
      if (value !== undefined) detail.push({ label: LOG_LABELS[field], value: value === '' ? 'removed' : value })
    }
    if (activities !== null) detail.push({ label: 'Activities', value: activities.join(', ') || 'removed' })
    const shared = Object.keys(fields).length > 0 || activities !== null
    if (shared) detail.push({ label: 'Who can see the log', value: guestViewers(file.day.visibleToParents, file.day.audienceFamilyIds, names) })

    if (incident !== null) {
      const merged = mergeIncident(file.details.incident, incident, '')
      if (!merged.ok) {
        return { ok: false, error: `The incident report still needs: ${merged.missing.map((k) => INCIDENT_LABELS[k].toLowerCase()).join(', ')}. Ask her.` }
      }
      for (const key of INCIDENT_KEYS) {
        if (merged.incident[key].trim() !== '') detail.push({ label: INCIDENT_LABELS[key], value: merged.incident[key] })
      }
      detail.push({ label: 'Who can see the incident', value: 'Only you, always.' })
    }
    if (removeIncident) detail.push({ label: 'Careful', value: 'The incident report is removed for good. It cannot be undone.' })
    if (shared && file.log !== null) {
      detail.push({ label: 'Careful', value: 'This guest already has a log. Anything above replaces what is in it; the rest stays.' })
    }

    // What the card was written from. At her tap, anything it would replace, and
    // who would read it, has to be the same still; see guestExecutors.ts.
    const seenNow: GuestLogSeen = {
      ...(shared ? { visible: file.day.visibleToParents, audience: file.day.audienceFamilyIds } : {}),
      fields: Object.fromEntries(GUEST_LOG_FIELDS.filter((f) => fields[f] !== undefined).map((f) => [f, file.log?.[f] ?? ''])),
      ...(activities !== null ? { activities: file.log?.activities ?? [] } : {}),
      ...(incident !== null || removeIncident ? { incident: file.details.incident } : {}),
    }
    const payload = { guestId, fields, activities, incident, removeIncident, seen: seenNow }
    const key = `guest.log.write:${JSON.stringify(payload)}`
    const seen = alreadyProposed(ctx, key)
    if (seen !== undefined) return proposed(seen)

    const logged = await propose(ctx, {
      instruction: ctx.instruction,
      tool: 'guest.log.write',
      riskTier: 'low',
      arguments: payload,
      subject: { childLabel: file.day.name, targets: [guestId] },
      model: ctx.model,
    })
    if (!logged.ok) return { ok: false, error: logged.error }

    const isNew = file.log === null && file.details.incident === null
    const preview: ActionPreview = {
      id: logged.value,
      kind: 'guest.log.write',
      title: isNew ? "Write a guest's log" : "Update a guest's log",
      summary: `${file.day.name} — ${file.day.date === ctx.today ? 'today' : prettyDate(file.day.date)}`,
      detail,
      confirmLabel: isNew ? 'Save the log' : 'Update it',
    }
    rememberProposal(ctx, key, preview)
    return proposed(preview)
  },
}

/* ------------------------------- guest.delete ------------------------------ */

const guestDelete: ToolSpec = {
  name: 'guest_delete',
  tier: 'medium',
  description:
    'Put the deletion of ONE drop-in guest entry in front of the owner, for an entry made by ' +
    'mistake. It goes with its times, log, photos, price and private details, and cannot be ' +
    'taken back. A guest who has gone home is checked out with guest_save, not deleted. Get ' +
    'the guestId from guest_list, and if more than one could be what she meant, ask which. ' +
    'This does NOT delete anything on its own: she sees it and taps once.',
  parameters: schema({ guestId: { type: 'string', description: 'From guest_list' } }, ['guestId']),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const guestId = readString(args, 'guestId')
    if (guestId === null) return { ok: false, error: 'Which guest? Give the guestId from guest_list' }
    const file = await readGuest(ctx, guestId)
    if (typeof file === 'string') return { ok: false, error: file }
    if (file === null) return { ok: true, data: { deleted: false, reason: 'No guest has that id. Look them up with guest_list' } }
    const names = await readFamilyNames(ctx)
    if (typeof names === 'string') return { ok: false, error: names }

    const { day, details, log } = file
    const payload = { guestId, name: day.name, date: day.date, fingerprint: guestFingerprint(file) }
    const key = `guest.delete:${JSON.stringify(payload)}`
    const seen = alreadyProposed(ctx, key)
    if (seen !== undefined) return proposed(seen)

    const logged = await propose(ctx, {
      instruction: ctx.instruction,
      tool: 'guest.delete',
      riskTier: 'medium',
      arguments: payload,
      subject: { childLabel: day.name, targets: [guestId] },
      model: ctx.model,
    })
    if (!logged.ok) return { ok: false, error: logged.error }

    const goes = ['their times and price', log === null ? '' : 'their log', details.incident === null ? '' : 'the incident report']
      .filter((part) => part !== '')
      .join(', ')
    const files = log?.attachments.length ?? 0
    const preview: ActionPreview = {
      id: logged.value,
      kind: 'guest.delete',
      title: 'Delete a guest',
      summary: `${day.name} — ${prettyDate(day.date)}`,
      detail: [
        { label: 'Guest', value: `${day.name}, ${prettyDate(day.date)}` },
        { label: 'Times', value: `in ${day.checkIn}, ${day.checkOut === null ? 'no check-out' : `out ${day.checkOut}`}` },
        { label: 'Price', value: priceWords(details) },
        { label: 'Who can see it now', value: guestViewers(day.visibleToParents, day.audienceFamilyIds, names) },
        { label: 'What goes', value: `${goes}${files > 0 ? `, ${String(files)} ${files === 1 ? 'photo or file' : 'photos or files'}` : ''}` },
        { label: 'Careful', value: 'This cannot be undone. There is no trash and no Undo for a delete.' },
      ],
      confirmLabel: 'Delete it for good',
    }
    rememberProposal(ctx, key, preview)
    return proposed(preview)
  },
}

export const guestTools: ToolSpec[] = [guestList, guestSave, guestLogWrite, guestDelete]
