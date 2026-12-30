/**
 * What runs when she approves a guest card. Registered in `execute.ts`, which
 * only `api/ai/confirm.ts` calls; see that file for the rules every executor
 * follows. Kept apart because guests touch none of the other records.
 *
 * `save_guest` refuses an entry that moved on since the card was made, and each
 * save is one transaction, so an approved card saves exactly what it showed or
 * nothing at all.
 */

import { guestLogPayload, guestProblem, guestProblemMessage } from '../../../src/lib/guests.js'
import type { GuestJson, GuestPrivateJson } from '../../../src/lib/database.types.js'
import { guestLogOnFile, sameValue } from '../../../src/lib/guestSave.js'
import type { Incident } from '../../../src/types.js'
import { prettyDate, timeInZone } from './clock.js'
import type { Executor } from './execute.js'
import { readString } from './tools/kit.js'
import { atTap, GUEST_LOG_FIELDS, guestFingerprint, readGuest } from './tools/guests.js'
import { mergeIncident, readIncidentArgs } from './tools/records.js'

const MOVED = 'This guest changed after I proposed that, so nothing was saved. Ask me again to see the latest.'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const textIn = (from: Record<string, unknown>, key: string): string => (typeof from[key] === 'string' ? from[key] : '')

/** The guest half of a stored proposal, or null when it is malformed. */
function readGuestJson(raw: unknown): GuestJson | null {
  if (!isRecord(raw)) return null
  const { name, date, checkIn, checkOut, visible, audience } = raw
  if (typeof name !== 'string' || typeof date !== 'string' || typeof checkIn !== 'string') return null
  if (checkOut !== null && typeof checkOut !== 'string') return null
  // Anything but a clear answer about who may see it stops the save.
  if (typeof visible !== 'boolean') return null
  let families: string[] | null = null
  if (audience !== null) {
    if (!Array.isArray(audience)) return null
    families = audience.filter((id): id is string => typeof id === 'string')
    if (families.length === 0 || families.length !== audience.length) return null
  }
  return { name, date, checkIn, checkOut, note: textIn(raw, 'note'), visible, audience: families }
}

function readDetailsJson(raw: unknown): GuestPrivateJson | null {
  if (!isRecord(raw)) return null
  const { amount, paidOn } = raw
  if (amount !== null && typeof amount !== 'number') return null
  if (paidOn !== null && typeof paidOn !== 'string') return null
  return {
    allergies: textIn(raw, 'allergies'),
    emergencyName: textIn(raw, 'emergencyName'),
    emergencyPhone: textIn(raw, 'emergencyPhone'),
    privateNote: textIn(raw, 'privateNote'),
    amount,
    paidOn,
    paidMethod: textIn(raw, 'paidMethod'),
  }
}

const saveGuestExecutor: Executor = {
  tool: 'guest.save',
  run: async (ctx, proposal) => {
    const id = readString(proposal.arguments, 'id')
    const guest = readGuestJson(proposal.arguments.guest)
    const details = readDetailsJson(proposal.arguments.details)
    const version = proposal.arguments.expectedVersion
    if (id === null || guest === null || details === null || (version !== null && typeof version !== 'number')) {
      return { ok: false, error: 'That guest card is missing something, so nothing was saved. Ask me again.' }
    }

    let before = null
    if (version !== null) {
      const file = await readGuest(ctx, id)
      if (typeof file === 'string') return { ok: false, error: file }
      if (file === null) return { ok: false, error: 'That guest is no longer on file, so nothing was saved.' }
      if (file.day.version !== version) return { ok: false, error: MOVED }
      before = { date: file.day.date, checkIn: file.day.checkIn, checkOut: file.day.checkOut }
    }

    // "now" was only for the day the card was made.
    if ((guest.checkIn === 'now' || guest.checkOut === 'now') && guest.date !== ctx.today) {
      return { ok: false, error: 'That card was from an earlier day, so "now" no longer fits. Ask me again with the time.' }
    }
    const saving: GuestJson = {
      ...guest,
      checkIn: atTap(guest.checkIn),
      checkOut: guest.checkOut === null ? null : atTap(guest.checkOut),
    }
    const problem = guestProblem(saving, before, { today: ctx.today, nowHHmm: timeInZone() })
    if (problem !== null) return { ok: false, error: guestProblemMessage(problem) }

    const saved = await ctx.caller.db.rpc('save_guest', {
      p_id: id,
      p_expected_version: version,
      p_guest: saving,
      p_private: details,
      p_reason: readString(proposal.arguments, 'reason') ?? '',
    })
    if (saved.error !== null) {
      return {
        ok: false,
        error: saved.error.message.includes('guest_changed')
          ? MOVED
          : `Could not save that guest: ${saved.error.message.replace(/^save_guest: /, '')}`,
      }
    }
    const out = saving.checkOut === null ? '' : `, out ${saving.checkOut}`
    return {
      ok: true,
      summary: `${version === null ? 'Added' : 'Saved'} ${saving.name}, ${prettyDate(saving.date)}: in ${saving.checkIn}${out}.${
        saving.visible ? '' : ' Only you can see it.'
      }`,
      targets: [id],
    }
  },
}

const guestLogExecutor: Executor = {
  tool: 'guest.log.write',
  run: async (ctx, proposal) => {
    const guestId = readString(proposal.arguments, 'guestId')
    if (guestId === null) return { ok: false, error: 'That log is missing which guest it was for' }
    // Merged into the log as it is now, not as it was when proposed, so photos
    // or lines she added herself while the card waited are kept. What the card
    // itself replaces must be as it was, or her own words would be overwritten.
    const file = await readGuest(ctx, guestId)
    if (typeof file === 'string') return { ok: false, error: file }
    if (file === null) return { ok: false, error: 'That guest is no longer on file, so nothing was saved.' }

    const { fields, activities, seen } = proposal.arguments
    const given = isRecord(fields) ? fields : {}
    if (!isRecord(seen) || !isRecord(seen.fields)) {
      return { ok: false, error: 'That log card is missing something, so nothing was saved. Ask me again.' }
    }
    const seenFields = seen.fields
    if ('visible' in seen && !(seen.visible === file.day.visibleToParents && sameValue(seen.audience, file.day.audienceFamilyIds))) {
      return { ok: false, error: 'Who can see this guest changed after I wrote that card, so nothing was saved. Ask me again and the card will show who would read it.' }
    }
    if (
      Object.keys(seenFields).some((key) => GUEST_LOG_FIELDS.some((f) => f === key && (file.log?.[f] ?? '') !== seenFields[key])) ||
      ('activities' in seen && !sameValue(seen.activities, file.log?.activities ?? [])) ||
      ('incident' in seen && !sameValue(seen.incident, file.details.incident))
    ) {
      return { ok: false, error: 'This log changed after I wrote that card, so nothing was saved. Ask me again to see the latest.' }
    }
    const [meals, naps, potty, mood, notes] = GUEST_LOG_FIELDS.map((key) =>
      typeof given[key] === 'string' ? given[key] : (file.log?.[key] ?? ''),
    )
    const log = guestLogPayload({
      meals: meals ?? '',
      naps: naps ?? '',
      potty: potty ?? '',
      mood: mood ?? '',
      notes: notes ?? '',
      activities: (Array.isArray(activities)
        ? activities.filter((entry): entry is string => typeof entry === 'string')
        : (file.log?.activities ?? [])
      ).join('\n'),
      attachments: file.log?.attachments ?? [],
    })

    let incident: Incident | null = file.details.incident
    const changes = readIncidentArgs(proposal.arguments.incident)
    if (proposal.arguments.removeIncident === true) incident = null
    else if (changes !== null) {
      const merged = mergeIncident(file.details.incident, changes, new Date().toISOString())
      if (!merged.ok) return { ok: false, error: `The incident report is missing: ${merged.missing.join(', ')}` }
      incident = merged.incident
    }

    const saved = await ctx.caller.db.rpc('save_guest_log', {
      p_guest_id: guestId,
      // Written as her, the same as a log typed into the console.
      p_log: log && { ...log, author: ctx.caller.name.length > 0 ? ctx.caller.name : "Auntie's Tykes" },
      p_incident: incident,
      p_expected: guestLogOnFile(file.day, file.log, file.details.incident),
    })
    if (saved.error !== null) {
      if (/guest_(log|sharing)_changed/.test(saved.error.message)) {
        return { ok: false, error: 'This guest changed while I was saving, so nothing was saved. Ask me again to see the latest.' }
      }
      return { ok: false, error: `Could not save that log: ${saved.error.message.replace(/^save_guest_log: /, '')}` }
    }
    return { ok: true, summary: `Saved ${file.day.name}'s log for ${prettyDate(file.day.date)}.`, targets: [guestId] }
  },
}

const deleteGuestExecutor: Executor = {
  tool: 'guest.delete',
  run: async (ctx, proposal) => {
    const guestId = readString(proposal.arguments, 'guestId')
    if (guestId === null) return { ok: false, error: 'That delete is missing which guest it was for' }
    const file = await readGuest(ctx, guestId)
    if (typeof file === 'string') return { ok: false, error: file }
    if (file === null) return { ok: true, summary: 'That guest was already gone, so nothing was changed.', targets: [guestId] }

    // The card listed what would go. More has been added since: she has not agreed to that.
    if (proposal.arguments.fingerprint !== guestFingerprint(file)) {
      return { ok: false, error: 'This guest changed after I showed you that card, so nothing was deleted. Ask me again to see what would go.' }
    }
    const removed = await ctx.caller.db.from('guest_days').delete().eq('id', guestId).eq('version', file.day.version).select('id')
    if (removed.error !== null) return { ok: false, error: `Could not delete that guest: ${removed.error.message}` }
    if (removed.data.length === 0) return { ok: false, error: 'That guest could not be deleted, so they are still there.' }

    const paths = (file.log?.attachments ?? []).map((a) => a.storagePath)
    let fileNote = ''
    if (paths.length > 0) {
      const files = await ctx.caller.db.storage.from('documents').remove(paths)
      if (files.error !== null) fileNote = ' The photos could not be removed from storage, but no family can open them any more.'
    }
    return { ok: true, summary: `Deleted ${file.day.name}, ${prettyDate(file.day.date)}.${fileNote}`, targets: [guestId] }
  },
}

export const guestExecutors: Executor[] = [saveGuestExecutor, guestLogExecutor, deleteGuestExecutor]
