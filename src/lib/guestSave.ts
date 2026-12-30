/**
 * Saving a guest, or a guest's log, so that what she is told is always true.
 *
 * Three things can go wrong with a save on a phone: the answer is lost though
 * the save landed, someone else (Ro, another tab) saved first, or the database
 * says no. This decides which happened, by reading the entry back when the
 * database reports a clash. The caller supplies the reads and writes, so the
 * decisions can be tested without one.
 *
 * Pure and import-free (type imports are erased), like src/lib/guests.ts.
 */
import type { GuestJson, GuestPrivateJson } from './database.types'
import type { GuestDay, GuestLog, GuestLogDraft, Incident } from '../types'

export type SaveOutcome =
  | { ok: true }
  | {
      ok: false
      /** False when the save may still have landed. Nothing it might list may then be deleted. */
      certain: boolean
      /** changed: someone saved first. sharing: who can see the guest changed. */
      why: 'changed' | 'sharing' | 'other'
      /** The database's own reason, ready to show; may be empty. */
      message: string
    }

/** The same value whatever order its keys are in. Postgres does not keep key order. */
export function sameValue(a: unknown, b: unknown): boolean {
  const ordered = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(ordered)
      : typeof value === 'object' && value !== null
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([x], [y]) => (x < y ? -1 : 1))
              .map(([key, entry]) => [key, ordered(entry)]),
          )
        : value
  return JSON.stringify(ordered(a)) === JSON.stringify(ordered(b))
}

/**
 * Only the database puts a code on an error, and it only answers with one after
 * rolling back. No code means the request or its answer was lost on the way.
 */
export function failure(error: unknown): SaveOutcome & { ok: false } {
  const message = error instanceof Error ? error.message : ''
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : ''
  const certain = typeof code === 'string' && code !== ''
  return { ok: false, certain, why: 'other', message: certain ? message.replace(/^save_guest(_log)?: /, '') : '' }
}

const said = (error: unknown, what: string): boolean => error instanceof Error && error.message.includes(what)

/* ---------------------------------- guest --------------------------------- */

export interface GuestSave {
  id: string
  /** The version she was editing; null adds a new guest. */
  expectedVersion: number | null
  guest: GuestJson
  /** Null leaves the price and private details exactly as they are. */
  details: GuestPrivateJson | null
  reason: string
}

export interface GuestOnFile {
  version: number
  guest: GuestJson
  details: GuestPrivateJson | null
}

export interface GuestIo {
  save: (args: GuestSave) => Promise<unknown>
  read: (id: string) => Promise<GuestOnFile | null>
}

const asSent = (file: GuestOnFile, args: GuestSave): boolean => {
  const plain = (guest: GuestJson): GuestJson => ({ ...guest, audience: guest.audience && [...guest.audience].sort() })
  return sameValue(plain(file.guest), plain(args.guest)) && (args.details === null || sameValue(file.details, args.details))
}

export async function saveGuestSafely(io: GuestIo, args: GuestSave): Promise<SaveOutcome> {
  try {
    await io.save(args)
    return { ok: true }
  } catch (error) {
    const exists = said(error, 'guest_days_pkey')
    if (!exists && !said(error, 'guest_changed')) return failure(error)

    let file: GuestOnFile | null
    try {
      file = await io.read(args.id)
    } catch (unread) {
      return { ...failure(unread), certain: false, message: '' }
    }
    if (file !== null && asSent(file, args)) return { ok: true }
    // A new guest's id belongs to one form. If it is on file at version 1, this
    // form's own earlier try landed without her being told, and what she wants
    // now, which may be narrower sharing, has to replace it.
    if (exists && file?.version === 1) return saveGuestSafely(io, { ...args, expectedVersion: 1, reason: '' })
    return { ok: false, certain: true, why: 'changed', message: '' }
  }
}

/* ----------------------------------- log ---------------------------------- */

/** What a log form, or a card from Ro, was written from. */
export interface GuestLogOnFile {
  log: GuestLogDraft | null
  incident: Incident | null
  visible: boolean
  audience: string[] | null
}

export function guestLogOnFile(
  day: Pick<GuestDay, 'visibleToParents' | 'audienceFamilyIds'>,
  log: GuestLog | null | undefined,
  incident: Incident | null,
): GuestLogOnFile {
  return {
    log: log
      ? {
          meals: log.meals,
          naps: log.naps,
          potty: log.potty,
          mood: log.mood,
          activities: log.activities,
          notes: log.notes,
          attachments: log.attachments,
        }
      : null,
    incident,
    visible: day.visibleToParents,
    audience: day.audienceFamilyIds,
  }
}

export interface GuestLogSave {
  guestId: string
  log: GuestLogDraft | null
  incident: Incident | null
  expected: GuestLogOnFile
}

export interface GuestLogIo {
  save: (args: GuestLogSave) => Promise<unknown>
  read: (guestId: string) => Promise<GuestLogOnFile | null>
}

export async function saveGuestLogSafely(io: GuestLogIo, args: GuestLogSave): Promise<SaveOutcome> {
  try {
    await io.save(args)
    return { ok: true }
  } catch (error) {
    if (said(error, 'guest_sharing_changed')) return { ok: false, certain: true, why: 'sharing', message: '' }
    if (!said(error, 'guest_log_changed')) return failure(error)
    try {
      const file = await io.read(args.guestId)
      // Exactly what was sent is on file: an earlier try landed unannounced.
      if (file !== null && sameValue(file.log, args.log) && sameValue(file.incident, args.incident)) return { ok: true }
    } catch (unread) {
      return { ...failure(unread), certain: false, message: '' }
    }
    return { ok: false, certain: true, why: 'changed', message: '' }
  }
}
