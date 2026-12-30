/**
 * The executor registry — where an approved proposal actually runs.
 *
 * This file is the single write path for every gated action, and
 * `api/ai/confirm.ts` is its only caller. That is the whole design: a tool that
 * needs her approval contains no write of its own, so there is no route from a
 * model's tool call to a changed record except through a proposal she tapped.
 * Phase 1's guarantee was "the gate is the absence of the tool"; this is the same
 * guarantee once the tools exist.
 *
 * An executor reads its arguments back out of the stored proposal rather than
 * being handed them. They were written before she saw the preview, so what runs
 * is what the preview described — the model gets no second turn between her
 * approval and the write. They come back out of jsonb as `unknown`, so they are
 * re-validated here through the same readers the tool used, not cast.
 *
 * `sendTarget` is how §7's send-time rule check becomes unskippable. Any executor
 * that puts a message in front of a family declares who it reaches, and the
 * generic path in confirm.ts checks the standing rules before dispatching. Put
 * inside each send executor instead, it would be one forgotten call away from a
 * message going to a family Melissa said to leave alone — which is the exact
 * failure `ai_standing_rules` exists to prevent.
 */

import type { Proposal } from './audit.js'
import type { Incident, ScheduleBlock, WeeklySchedule } from '../../../src/types.js'
import { diffDay, problemMessage, summarizeDay, validateVisits, type VisitDraft } from '../../../src/lib/attendanceEdit.js'
import { audienceGrantsNewAccess, audienceLabel } from '../../../src/lib/documentAudience.js'
import { sameValue } from '../../../src/lib/guestSave.js'
import { formatDayBlocks, formatWeeklySchedule } from '../../../src/lib/schedule.js'
import { prettyDate } from './clock.js'
import { uid } from './ids.js'
import { retireRule, saveRule, type SendTarget } from './rules.js'
import { readPendingRule } from './tools/rules.js'
import { readAmount, readInvoiceBalance, readMethod, readPendingInvoice, toCents } from './tools/billing.js'
import { DEFAULT_TEACHER, exactPattern, pickHue, readPendingFamily } from './tools/families.js'
import {
  canonical,
  familyUsingEmail,
  readChildChanges,
  readFamilyChanges,
  readUnenrollPayload,
  type ChildChanges,
  type FamilyChanges,
} from './tools/familyEdits.js'
import { emailInUse, LOGIN_SECRET, readPendingLogin } from './tools/accounts.js'
import { familyWithEmail, readEnrollmentSnapshot } from './tools/enrollments.js'
import { createParentAccount } from '../parentLogin.js'
import { guestExecutors } from './guestExecutors.js'
import { money } from './projection.js'
import { readInt, readString, type ToolContext } from './tools/kit.js'
import {
  attendanceId,
  isEmptyLog,
  LOG_COLUMNS,
  LOG_FIELDS,
  mergeIncident,
  readIncidentArgs,
  stampTime,
  visitId,
} from './tools/records.js'
import { MAX_SCHEDULE_NOTE, readBlocks, readRealDate, readWeek } from './tools/schedules.js'

/**
 * How long "undo" stays offered after a send — §8's undo window.
 *
 * Five minutes, and it is a real undo rather than a gesture: a send here writes
 * database rows and nothing else, so deleting them removes the message from the
 * parent's portal completely. §8 hedges with "if the transport allows"; with no
 * email integration in this codebase, it entirely does. The only thing undo
 * cannot take back is a parent who already had the portal open and read it,
 * which no window length fixes.
 */
const UNDO_WINDOW_MS = 5 * 60_000

/** The author fields on anything Ro sends. She writes as Melissa, not as herself. */
function authorOf(ctx: ToolContext): { author_id: string; author_name: string } {
  return {
    author_id: ctx.caller.id,
    // Same fallback as AdminMessages.tsx, so a profile with no name reads the
    // same whether the message came from the form or from Ro.
    author_name: ctx.caller.name.length > 0 ? ctx.caller.name : "Auntie's Tykes",
  }
}

export type ExecutionOutcome =
  | {
      ok: true
      /** One line for her, for the audit row and for the panel. */
      summary: string
      /** Ids of whatever was created or changed, for the audit row. */
      targets?: unknown[]
      /** How long "undo" stays offered, per §8. Omitted when undo is impossible. */
      undoMs?: number
    }
  | { ok: false; error: string }

export interface Executor {
  tool: string
  /**
   * `secret` is the value she typed on the card at her tap, or null. Only an
   * executor that declares `secret` below is ever handed one — approval.ts
   * refuses a secret sent for any other — and it must not be returned, logged or
   * put into an outcome.
   */
  run: (ctx: ToolContext, proposal: Proposal, secret: string | null) => Promise<ExecutionOutcome>
  /**
   * Declared by an executor that needs a value typed at her tap. approval.ts
   * checks the length BEFORE claiming the proposal, so a short password leaves
   * the card live to correct rather than spent.
   */
  secret?: { minLength: number; maxLength: number }
  /**
   * Set by anything that sends. Declaring it opts the executor into the
   * standing-rule check and the rate limit; returning null means this particular
   * proposal reaches nobody.
   */
  sendTarget?: (proposal: Proposal) => SendTarget | null
  /** How many families this proposal reaches, for §8's blast-radius accounting. */
  recipientCount?: (proposal: Proposal) => number
  /**
   * Takes it back, within §8's undo window. Set only where that is genuinely
   * possible — an executor without this one offers no undo rather than offering a
   * button that cannot deliver. `targets` is what the executed run recorded.
   */
  undo?: (ctx: ToolContext, targets: unknown[]) => Promise<ExecutionOutcome>
}

/** Reads the ids an executed run recorded, discarding anything else. */
function idsFrom(targets: unknown[]): string[] {
  return targets.filter((value): value is string => typeof value === 'string' && value.length > 0)
}

const saveRuleExecutor: Executor = {
  tool: 'rule.save',
  run: async (ctx, proposal) => {
    const pending = readPendingRule(proposal.arguments)
    if (typeof pending === 'string') return { ok: false, error: pending }

    const saved = await saveRule(ctx, {
      kind: pending.kind,
      said: pending.said,
      summary: pending.summary,
      familyId: pending.familyId,
      familyLabel: pending.familyLabel,
      channel: pending.channel,
      blocksSends: pending.blocksSends,
      holdUntil: pending.holdUntil,
    })
    if (!saved.ok) return { ok: false, error: saved.error }
    return { ok: true, summary: `Saved: ${pending.summary}`, targets: [saved.value.id] }
  },
}

const retireRuleExecutor: Executor = {
  tool: 'rule.retire',
  run: async (ctx, proposal) => {
    const ruleId = readString(proposal.arguments, 'ruleId')
    if (ruleId === null) return { ok: false, error: 'That action is missing the rule it referred to' }

    const retired = await retireRule(ctx, ruleId)
    if (!retired.ok) return { ok: false, error: retired.error }
    if (!retired.value) {
      // Turned off in the meantime — by her, or by a second tap on the same card.
      return { ok: false, error: 'That rule was already turned off' }
    }
    return { ok: true, summary: 'Rule turned off. It stays on record.', targets: [ruleId] }
  },
}

/**
 * Sends one message, mirroring `startThread` / `sendThreadMessage` in useStore.ts.
 *
 * Thread row first, then the message — the same order the store uses, and for the
 * store's stated reason: `threads.updated_at` drives the inbox ordering, and the
 * message rows reference the thread. The store's own comment records what
 * happened when that was got wrong ("the opening message stayed in the cache
 * alone, so it vanished on reload and the owner never saw it").
 */
const sendMessageExecutor: Executor = {
  tool: 'message.send',
  sendTarget: (proposal): SendTarget | null => {
    const familyId = readString(proposal.arguments, 'familyId')
    return familyId === null ? null : { familyIds: [familyId], channel: 'message' }
  },
  recipientCount: () => 1,
  run: async (ctx, proposal) => {
    const familyId = readString(proposal.arguments, 'familyId')
    const body = readString(proposal.arguments, 'body')
    const subject = readString(proposal.arguments, 'subject')
    if (familyId === null || body === null) {
      return { ok: false, error: 'That message is missing who it was for, or what it said' }
    }

    const now = new Date().toISOString()
    let threadId = readString(proposal.arguments, 'threadId')

    if (threadId === null) {
      if (subject === null) return { ok: false, error: 'That message has no subject' }
      threadId = uid('thr')
      const created = await ctx.caller.db
        .from('threads')
        .insert({ id: threadId, family_id: familyId, subject, updated_at: now })
      if (created.error !== null) {
        return { ok: false, error: `Could not start that conversation: ${created.error.message}` }
      }
    } else {
      // Re-checked at execution, not trusted from the proposal: the thread could
      // have been deleted, or (worse) the family boundary could have changed,
      // between her reading the preview and tapping it.
      const thread = await ctx.caller.db
        .from('threads')
        .select('id, family_id')
        .eq('id', threadId)
        .maybeSingle()
      if (thread.error !== null) {
        return { ok: false, error: `Could not read that conversation: ${thread.error.message}` }
      }
      if (thread.data === null) return { ok: false, error: 'That conversation no longer exists' }
      if (thread.data.family_id !== familyId) {
        return { ok: false, error: 'That conversation belongs to a different family now' }
      }
      const touched = await ctx.caller.db
        .from('threads')
        .update({ updated_at: now })
        .eq('id', threadId)
      if (touched.error !== null) {
        return { ok: false, error: `Could not update that conversation: ${touched.error.message}` }
      }
    }

    const messageId = uid('msg')
    const written = await ctx.caller.db.from('thread_messages').insert({
      id: messageId,
      thread_id: threadId,
      from_role: 'admin',
      body,
      at: now,
      ...authorOf(ctx),
    })
    if (written.error !== null) {
      return { ok: false, error: `Could not send that message: ${written.error.message}` }
    }

    return {
      ok: true,
      summary: `Sent to ${proposal.familyLabel}. They'll see it in their portal.`,
      targets: [threadId, messageId],
      undoMs: UNDO_WINDOW_MS,
    }
  },
  undo: async (ctx, targets) => {
    const [threadId, messageId] = idsFrom(targets)
    if (threadId === undefined || messageId === undefined) {
      return { ok: false, error: 'I did not record enough about that send to take it back' }
    }

    const removed = await ctx.caller.db.from('thread_messages').delete().eq('id', messageId)
    if (removed.error !== null) {
      return { ok: false, error: `Could not pull that message back: ${removed.error.message}` }
    }

    // A conversation Ro started and then unsent would otherwise sit in the inbox
    // as an empty thread. Removed only when nothing else is in it — a reply that
    // was undone must never take an existing conversation down with it.
    const remaining = await ctx.caller.db
      .from('thread_messages')
      .select('id')
      .eq('thread_id', threadId)
      .limit(1)
    if (remaining.error === null && remaining.data.length === 0) {
      await ctx.caller.db.from('threads').delete().eq('id', threadId)
    }

    return { ok: true, summary: 'Pulled back. It is gone from their portal.' }
  },
}

/** Posts one announcement, mirroring `addAnnouncement` in useStore.ts. */
const sendAnnouncementExecutor: Executor = {
  tool: 'announcement.send',
  sendTarget: (proposal): SendTarget | null => {
    const audience = readString(proposal.arguments, 'audience')
    if (audience === null) return null
    return {
      familyIds: audience === 'all' ? 'all' : [audience],
      channel: 'announcement',
    }
  },
  recipientCount: (proposal) => readInt(proposal.arguments, 'recipientCount', 1, 500, 1),
  run: async (ctx, proposal) => {
    const audience = readString(proposal.arguments, 'audience')
    const title = readString(proposal.arguments, 'title')
    const body = readString(proposal.arguments, 'body')
    if (audience === null || title === null || body === null) {
      return { ok: false, error: 'That announcement is missing its audience, title or wording' }
    }

    const id = uid('an')
    const written = await ctx.caller.db.from('announcements').insert({
      id,
      title,
      body,
      // NULL is the app's 'all' audience — see fromAnnouncement in src/lib/db.ts.
      audience_family_id: audience === 'all' ? null : audience,
      date: new Date().toISOString(),
    })
    if (written.error !== null) {
      return { ok: false, error: `Could not post that announcement: ${written.error.message}` }
    }

    const reach = readInt(proposal.arguments, 'recipientCount', 1, 500, 1)
    return {
      ok: true,
      summary:
        reach > 1
          ? `Posted to ${String(reach)} families. They'll see it in their portals.`
          : `Posted for ${proposal.familyLabel}. They'll see it in their portal.`,
      targets: [id],
      undoMs: UNDO_WINDOW_MS,
    }
  },
  undo: async (ctx, targets) => {
    const [id] = idsFrom(targets)
    if (id === undefined) {
      return { ok: false, error: 'I did not record enough about that post to take it back' }
    }
    const removed = await ctx.caller.db.from('announcements').delete().eq('id', id)
    if (removed.error !== null) {
      return { ok: false, error: `Could not pull that announcement back: ${removed.error.message}` }
    }
    return { ok: true, summary: 'Pulled back. It is gone from their portals.' }
  },
}

/** What an announcement said before Ro edited it, kept in the audit row so Undo can put it back. */
interface AnnouncementBefore {
  title: string
  body: string
  audience_family_id: string | null
  date: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readAnnouncementBefore(targets: unknown[]): AnnouncementBefore | null {
  for (const value of targets) {
    if (!isRecord(value)) continue
    const { title, body, audience_family_id: audience, date } = value
    if (
      typeof title === 'string' &&
      typeof body === 'string' &&
      (audience === null || typeof audience === 'string') &&
      typeof date === 'string'
    ) {
      return { title, body, audience_family_id: audience, date }
    }
  }
  return null
}

/**
 * Edits one announcement, mirroring `updateAnnouncement` in useStore.ts: the new
 * wording and audience, re-stamped to now so it moves into this week and shows as
 * New to families again. The attached file is left alone.
 *
 * Re-read at execution rather than trusted from the proposal — she may have
 * edited or deleted it on the Messages page while the card waited — and what it
 * said just before is recorded, so Undo puts back that exact version, its
 * original date (and so its original week) included.
 */
const editAnnouncementExecutor: Executor = {
  tool: 'announcement.edit',
  sendTarget: (proposal): SendTarget | null => {
    const audience = readString(proposal.arguments, 'audience')
    if (audience === null) return null
    return {
      familyIds: audience === 'all' ? 'all' : [audience],
      channel: 'announcement',
    }
  },
  recipientCount: (proposal) => readInt(proposal.arguments, 'recipientCount', 1, 500, 1),
  run: async (ctx, proposal) => {
    const id = readString(proposal.arguments, 'announcementId')
    const audience = readString(proposal.arguments, 'audience')
    const title = readString(proposal.arguments, 'title')
    const body = readString(proposal.arguments, 'body')
    if (id === null || audience === null || title === null || body === null) {
      return { ok: false, error: 'That edit is missing which announcement, its audience, title or wording' }
    }

    const existing = await ctx.caller.db
      .from('announcements')
      .select('id, title, body, audience_family_id, date')
      .eq('id', id)
      .maybeSingle()
    if (existing.error !== null) {
      return { ok: false, error: `Could not check that announcement: ${existing.error.message}` }
    }
    if (existing.data === null) {
      return { ok: false, error: 'That announcement has been deleted, so there was nothing to change.' }
    }
    const before: AnnouncementBefore = {
      title: existing.data.title,
      body: existing.data.body,
      audience_family_id: existing.data.audience_family_id,
      date: existing.data.date,
    }

    const updated = await ctx.caller.db
      .from('announcements')
      .update({
        title,
        body,
        // NULL is the app's 'all' audience — see fromAnnouncement in src/lib/db.ts.
        audience_family_id: audience === 'all' ? null : audience,
        date: new Date().toISOString(),
      })
      .eq('id', id)
      .select('id')
    if (updated.error !== null) {
      return { ok: false, error: `Could not save that announcement: ${updated.error.message}` }
    }
    if (updated.data.length === 0) {
      return { ok: false, error: 'That announcement could not be changed, so it still says what it did.' }
    }

    const reach = readInt(proposal.arguments, 'recipientCount', 1, 500, 1)
    return {
      ok: true,
      summary:
        reach > 1
          ? `Updated for ${String(reach)} families. It moved to this week and shows as New in their portals.`
          : `Updated for ${proposal.familyLabel}. It moved to this week and shows as New in their portal.`,
      targets: [id, before],
      undoMs: UNDO_WINDOW_MS,
    }
  },
  undo: async (ctx, targets) => {
    const [id] = idsFrom(targets)
    const before = readAnnouncementBefore(targets)
    if (id === undefined || before === null) {
      return { ok: false, error: 'I did not record enough about that edit to take it back' }
    }
    const restored = await ctx.caller.db.from('announcements').update(before).eq('id', id).select('id')
    if (restored.error !== null) {
      return { ok: false, error: `Could not put that announcement back: ${restored.error.message}` }
    }
    if (restored.data.length === 0) {
      return { ok: false, error: 'That announcement has since been deleted, so there was nothing to put back.' }
    }
    return { ok: true, summary: 'Put back. It says what it did before, in its original week.' }
  },
}

/** The private bucket announcement attachments live in; see migration 0011. */
const ATTACHMENT_BUCKET = 'documents'

/**
 * Deletes one announcement, mirroring `deleteAnnouncement` in useStore.ts: the row
 * first, then its attached file.
 *
 * No undo, and none is offered: this app has no trash, and the card told her so
 * before she tapped. Re-read at execution rather than trusted from the proposal —
 * she may have deleted it from the Messages page while the card waited. With the
 * row gone, the storage read policy lets no family reach the file, so a file that
 * fails to delete is reported but is an orphan nobody can open, not a leak.
 */
const deleteAnnouncementExecutor: Executor = {
  tool: 'announcement.delete',
  run: async (ctx, proposal) => {
    const id = readString(proposal.arguments, 'announcementId')
    if (id === null) return { ok: false, error: 'That delete is missing which announcement it was for' }

    const existing = await ctx.caller.db
      .from('announcements')
      .select('id, title, attachment_storage_path')
      .eq('id', id)
      .maybeSingle()
    if (existing.error !== null) {
      return { ok: false, error: `Could not check that announcement: ${existing.error.message}` }
    }
    if (existing.data === null) {
      return { ok: true, summary: 'That announcement was already gone, so nothing was changed.', targets: [id] }
    }

    const removed = await ctx.caller.db.from('announcements').delete().eq('id', id).select('id')
    if (removed.error !== null) {
      return { ok: false, error: `Could not delete that announcement: ${removed.error.message}` }
    }
    if (removed.data.length === 0) {
      return { ok: false, error: 'That announcement could not be deleted, so it is still there.' }
    }

    const path = existing.data.attachment_storage_path
    let fileNote = ''
    if (typeof path === 'string' && path.length > 0) {
      const file = await ctx.caller.db.storage.from(ATTACHMENT_BUCKET).remove([path])
      if (file.error !== null) {
        fileNote = ' Its attached file could not be removed, but no family can open it any more.'
      }
    }
    return {
      ok: true,
      summary: `Deleted "${existing.data.title}". It is gone from the portals.${fileNote}`,
      targets: [id],
    }
  },
}

/**
 * Deletes one whole conversation, mirroring `deleteThread` in useStore.ts.
 *
 * The messages go with the thread: `thread_messages.thread_id` is
 * `on delete cascade`. No undo, and none is offered; the card said so before she
 * tapped. Re-read at execution, in case she deleted it from the Messages page
 * while the card waited.
 */
const deleteThreadExecutor: Executor = {
  tool: 'thread.delete',
  run: async (ctx, proposal) => {
    const id = readString(proposal.arguments, 'threadId')
    if (id === null) return { ok: false, error: 'That delete is missing which conversation it was for' }

    const existing = await ctx.caller.db.from('threads').select('id, subject').eq('id', id).maybeSingle()
    if (existing.error !== null) {
      return { ok: false, error: `Could not check that conversation: ${existing.error.message}` }
    }
    if (existing.data === null) {
      return { ok: true, summary: 'That conversation was already gone, so nothing was changed.', targets: [id] }
    }

    const removed = await ctx.caller.db.from('threads').delete().eq('id', id).select('id')
    if (removed.error !== null) {
      return { ok: false, error: `Could not delete that conversation: ${removed.error.message}` }
    }
    if (removed.data.length === 0) {
      return { ok: false, error: 'That conversation could not be deleted, so it is still there.' }
    }
    return {
      ok: true,
      summary: `Deleted "${existing.data.subject}". It is gone from their portal.`,
      targets: [id],
    }
  },
}

/**
 * Sets attendance, mirroring `checkIn` / `checkOut` / `markAbsent` in useStore.ts.
 *
 * Each arrival and departure is its own row in `attendance_visits` (migration
 * 0020); `attendance` stays the day summary (first arrival, latest departure,
 * status) and carries `unique (child_id, date)`. Re-read at execution, not
 * trusted from the proposal: she may have checked the child in from the
 * attendance sheet in the meantime. Recorded times are never erased: a second
 * check-in adds a visit, and absent is refused once any time is on file.
 */
const attendanceExecutor: Executor = {
  tool: 'attendance.set',
  run: async (ctx, proposal) => {
    const childId = readString(proposal.arguments, 'childId')
    const date = readString(proposal.arguments, 'date')
    const action = readString(proposal.arguments, 'action')
    const note = readString(proposal.arguments, 'note') ?? ''
    if (childId === null || date === null || action === null) {
      return { ok: false, error: 'That attendance change is missing who or when it was for' }
    }

    const existing = await ctx.caller.db
      .from('attendance')
      .select('id, check_in, check_out, status')
      .eq('child_id', childId)
      .eq('date', date)
      .maybeSingle()
    if (existing.error !== null) {
      return { ok: false, error: `Could not read that attendance record: ${existing.error.message}` }
    }
    const visits = await ctx.caller.db
      .from('attendance_visits')
      .select('id, check_in, check_out')
      .eq('child_id', childId)
      .eq('date', date)
    if (visits.error !== null) {
      return { ok: false, error: `Could not read the visits that day: ${visits.error.message}` }
    }
    const open = visits.data.find((visit) => visit.check_out === null)

    const at = stampTime()
    const label = proposal.childLabel.length > 0 ? proposal.childLabel : 'They'

    if (action === 'out') {
      if (existing.data === null) return { ok: false, error: 'There is no record for them that day' }
      if (open === undefined) return { ok: false, error: 'They are not checked in right now' }
      const closed = await ctx.caller.db.from('attendance_visits').update({ check_out: at }).eq('id', open.id)
      if (closed.error !== null) return { ok: false, error: `Could not check them out: ${closed.error.message}` }
      const done = await ctx.caller.db
        .from('attendance')
        .update({ check_out: at, status: 'checked-out' })
        .eq('id', existing.data.id)
      if (done.error !== null) return { ok: false, error: `Could not check them out: ${done.error.message}` }
      return { ok: true, summary: `${label} checked out at ${at}.`, targets: [existing.data.id, open.id] }
    }

    if (action === 'absent') {
      if (visits.data.length > 0 || (existing.data !== null && existing.data.check_in !== null)) {
        return {
          ok: false,
          error: 'They already have check-in times that day, and recorded times are never erased',
        }
      }
      if (existing.data !== null) {
        const done = await ctx.caller.db
          .from('attendance')
          .update({ status: 'absent', check_in: null, check_out: null, note })
          .eq('id', existing.data.id)
        if (done.error !== null) return { ok: false, error: `Could not update that record: ${done.error.message}` }
        return { ok: true, summary: `${label} marked absent.`, targets: [existing.data.id] }
      }
      const id = attendanceId()
      const created = await ctx.caller.db
        .from('attendance')
        .insert({ id, child_id: childId, date, status: 'absent', check_in: null, check_out: null, note })
      if (created.error !== null) return { ok: false, error: `Could not record that: ${created.error.message}` }
      return { ok: true, summary: `${label} marked absent.`, targets: [id] }
    }

    // Check in: a new visit, earlier ones untouched. The visit goes in first so
    // the database's one-open-visit rule refuses a double check-in outright.
    if (open !== undefined) return { ok: false, error: 'They are already checked in' }
    const newVisit = visitId()
    const opened = await ctx.caller.db
      .from('attendance_visits')
      .insert({ id: newVisit, child_id: childId, date, check_in: at, check_out: null })
    if (opened.error !== null) return { ok: false, error: `Could not check them in: ${opened.error.message}` }

    const day =
      existing.data !== null
        ? await ctx.caller.db
            .from('attendance')
            // The day keeps its FIRST arrival; coming back sets status, not the time.
            .update({ status: 'present', check_in: existing.data.check_in ?? at, check_out: null })
            .eq('id', existing.data.id)
        : await ctx.caller.db
            .from('attendance')
            .insert({ id: attendanceId(), child_id: childId, date, status: 'present', check_in: at, check_out: null, note: '' })
    if (day.error !== null) {
      // Take the visit back out so the two tables never disagree.
      const undone = await ctx.caller.db.from('attendance_visits').delete().eq('id', newVisit)
      return {
        ok: false,
        error:
          `Could not check them in: ${day.error.message}` +
          (undone.error === null ? '' : ` (and the half-made visit could not be removed: ${undone.error.message})`),
      }
    }
    return {
      ok: true,
      summary:
        visits.data.length > 0
          ? `${label} checked back in at ${at}. Earlier times today are kept.`
          : `${label} checked in at ${at}.`,
      targets: existing.data !== null ? [existing.data.id, newVisit] : [newVisit],
    }
  },
}

/** A list of visits read back out of a stored proposal, or null when it is malformed. */
function readVisitList(value: unknown): VisitDraft[] | null {
  if (!Array.isArray(value)) return null
  const visits: VisitDraft[] = []
  for (const entry of value as unknown[]) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return null
    const { id, checkIn, checkOut } = entry as Record<string, unknown>
    if (typeof id !== 'string' || typeof checkIn !== 'string') return null
    if (checkOut !== null && typeof checkOut !== 'string') return null
    visits.push({ id, checkIn, checkOut })
  }
  return visits
}

const sameVisits = (a: readonly VisitDraft[], b: readonly VisitDraft[]): boolean => {
  const key = (visits: readonly VisitDraft[]): string =>
    JSON.stringify([...visits].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).map((v) => [v.id, v.checkIn, v.checkOut]))
  return key(a) === key(b)
}

/**
 * Corrects one day's times, the same way the console's "Edit times" does: one
 * atomic `correct_attendance_day` call (migration 0028) that writes the visits,
 * the day summary and the owner's private correction rows (families never see them).
 *
 * The day is re-read here and must still match what Ro looked at when she made
 * the proposal; if the tablet or another window changed it in between, nothing
 * is written and she is told to ask again. The rules run a second time on the
 * server side too, so an approved card can never save times the editor would
 * have refused.
 */
const attendanceCorrectExecutor: Executor = {
  tool: 'attendance.correct',
  run: async (ctx, proposal) => {
    const childId = readString(proposal.arguments, 'childId')
    const date = readString(proposal.arguments, 'date')
    const whenNoneRaw = readString(proposal.arguments, 'whenNone')
    const reason = readString(proposal.arguments, 'reason') ?? ''
    const before = readVisitList(proposal.arguments.before)
    const after = readVisitList(proposal.arguments.after)
    if (childId === null || date === null || before === null || after === null) {
      return { ok: false, error: 'That correction is missing who or which day it was for' }
    }
    const whenNone = whenNoneRaw === 'absent' ? 'absent' : 'expected'

    const day = await ctx.caller.db.from('attendance').select('status').eq('child_id', childId).eq('date', date).maybeSingle()
    if (day.error !== null) return { ok: false, error: `Could not read that attendance record: ${day.error.message}` }
    const visitRows = await ctx.caller.db.from('attendance_visits').select('id, check_in, check_out').eq('child_id', childId).eq('date', date)
    if (visitRows.error !== null) return { ok: false, error: `Could not read the visits that day: ${visitRows.error.message}` }
    const current: VisitDraft[] = visitRows.data.map((row) => ({
      id: row.id,
      checkIn: row.check_in.slice(0, 5),
      checkOut: row.check_out === null ? null : row.check_out.slice(0, 5),
    }))
    if (!sameVisits(current, before)) {
      return { ok: false, error: 'This day changed after I proposed that, so nothing was saved. Ask me again to see the latest times.' }
    }

    const problems = validateVisits(after, current, { date, today: ctx.today, nowHHmm: stampTime() })
    const first = problems[0]
    if (first !== undefined) return { ok: false, error: problemMessage(first.code) }

    const summary = summarizeDay(after, whenNone)
    const status = day.data?.status ?? null
    const corrections = diffDay({ visits: current, status }, { visits: after, status: summary.status }).map((draft) => ({
      id: uid('cor'),
      kind: draft.kind,
      visitId: draft.visitId,
      beforeIn: draft.beforeIn,
      beforeOut: draft.beforeOut,
      afterIn: draft.afterIn,
      afterOut: draft.afterOut,
      beforeStatus: draft.beforeStatus,
      afterStatus: draft.afterStatus,
    }))
    if (corrections.length === 0) return { ok: false, error: 'Those are the times already on file, so nothing was changed' }

    const saved = await ctx.caller.db.rpc('correct_attendance_day', {
      p_child_id: childId,
      p_date: date,
      p_expected: current,
      p_visits: after,
      p_status: summary.status,
      p_note: null,
      p_reason: reason,
      p_corrections: corrections,
    })
    if (saved.error !== null) {
      return {
        ok: false,
        error: saved.error.message.includes('attendance_day_changed')
          ? 'This day changed while I was saving, so nothing was saved. Ask me again to see the latest times.'
          : `Could not correct those times: ${saved.error.message}`,
      }
    }
    const label = proposal.childLabel.length > 0 ? proposal.childLabel : 'Their'
    return {
      ok: true,
      summary: `${label}'s times for ${prettyDate(date)} were corrected. Families only see the new times, never that they were changed.`,
      targets: corrections.map((correction) => correction.id),
    }
  },
}

/**
 * Writes or updates one daily log. Refused when a part the card replaces is no
 * longer what it was when she was shown the card; the rest is left alone.
 */
const dailyLogExecutor: Executor = {
  tool: 'dailyLog.write',
  run: async (ctx, proposal) => {
    const childId = readString(proposal.arguments, 'childId')
    const date = readString(proposal.arguments, 'date')
    if (childId === null || date === null) {
      return { ok: false, error: 'That log is missing who or when it was for' }
    }

    const rawFields = proposal.arguments.fields
    const fields: Record<string, string> = {}
    if (typeof rawFields === 'object' && rawFields !== null) {
      for (const [key, value] of Object.entries(rawFields as Record<string, unknown>)) {
        if (typeof value === 'string') fields[key] = value
      }
    }
    const rawActivities = proposal.arguments.activities
    const activities = Array.isArray(rawActivities)
      ? rawActivities.filter((entry): entry is string => typeof entry === 'string')
      : null

    const incidentChanges = readIncidentArgs(proposal.arguments.incident)
    const removeIncident = proposal.arguments.removeIncident === true

    // Re-read rather than trusting the proposal's logId: she may have written the
    // log herself between reading this and tapping it.
    const existing = await ctx.caller.db
      .from('daily_logs')
      .select(LOG_COLUMNS)
      .eq('child_id', childId)
      .eq('date', date)
      .maybeSingle()
    if (existing.error !== null) {
      return { ok: false, error: `Could not read that log: ${existing.error.message}` }
    }

    const label = proposal.childLabel.length > 0 ? proposal.childLabel : 'that child'
    const file = existing.data

    const rawSeen = proposal.arguments.seen
    const seen = typeof rawSeen === 'object' && rawSeen !== null ? (rawSeen as Record<string, unknown>) : null
    if (seen === null || typeof seen.fields !== 'object' || seen.fields === null) {
      return { ok: false, error: 'That log card is missing something, so nothing was saved. Ask me again.' }
    }
    const seenFields = seen.fields as Record<string, unknown>
    if (
      LOG_FIELDS.some((key) => key in seenFields && (file?.[key] ?? '') !== seenFields[key]) ||
      ('activities' in seen && !sameValue(seen.activities, file?.activities ?? [])) ||
      ('incident' in seen && !sameValue(seen.incident, file?.incident ?? null))
    ) {
      return { ok: false, error: `${label}'s log changed after I wrote that card, so nothing was saved. Ask me again to see the latest.` }
    }

    // Merged against the incident as it is now, not as it was when proposed.
    let incident: Incident | null | undefined
    if (removeIncident) {
      incident = null
    } else if (incidentChanges !== null) {
      const merged = mergeIncident(existing.data?.incident ?? null, incidentChanges, new Date().toISOString())
      if (!merged.ok) {
        return { ok: false, error: `The incident report is missing: ${merged.missing.join(', ')}` }
      }
      incident = merged.incident
    }

    if (
      isEmptyLog({
        meals: fields.meals ?? file?.meals ?? '',
        naps: fields.naps ?? file?.naps ?? '',
        potty: fields.potty ?? file?.potty ?? '',
        mood: fields.mood ?? file?.mood ?? '',
        notes: fields.notes ?? file?.notes ?? '',
        activities: activities ?? file?.activities ?? [],
        photos: file?.photos ?? [],
        attachments: file?.attachments ?? [],
        incident: incident === undefined ? (file?.incident ?? null) : incident,
      })
    ) {
      return { ok: false, error: `That would leave ${label}'s log empty, so nothing was saved. You can delete it from the Daily logs page.` }
    }

    if (existing.data !== null) {
      // Typed rather than a loose record: the generated Update shape rejects an
      // index signature, and a silent cast here would let a stray key through to
      // a child's record.
      const patch: {
        meals?: string
        naps?: string
        potty?: string
        mood?: string
        notes?: string
        activities?: string[]
        incident?: Incident | null
      } = {}
      if (fields.meals !== undefined) patch.meals = fields.meals
      if (fields.naps !== undefined) patch.naps = fields.naps
      if (fields.potty !== undefined) patch.potty = fields.potty
      if (fields.mood !== undefined) patch.mood = fields.mood
      if (fields.notes !== undefined) patch.notes = fields.notes
      if (activities !== null) patch.activities = activities
      if (incident !== undefined) patch.incident = incident
      const done = await ctx.caller.db.from('daily_logs').update(patch).eq('id', existing.data.id)
      if (done.error !== null) return { ok: false, error: `Could not update that log: ${done.error.message}` }
      return { ok: true, summary: `Updated ${label}'s log.`, targets: [existing.data.id] }
    }

    const id = uid('dl')
    const created = await ctx.caller.db.from('daily_logs').insert({
      id,
      child_id: childId,
      date,
      meals: fields.meals ?? '',
      naps: fields.naps ?? '',
      potty: fields.potty ?? '',
      mood: fields.mood ?? '',
      notes: fields.notes ?? '',
      activities: activities ?? [],
      incident: incident ?? null,
      // Written as her, the same as a log typed into the console.
      author: ctx.caller.name.length > 0 ? ctx.caller.name : "Auntie's Tykes",
      author_id: ctx.caller.id,
    })
    if (created.error !== null) {
      return { ok: false, error: `Could not save that log: ${created.error.message}` }
    }
    return { ok: true, summary: `Saved ${label}'s log.`, targets: [id] }
  },
}

/** Adds or changes one calendar event, mirroring `addCalendarEvent` / `updateCalendarEvent`. */
const calendarExecutor: Executor = {
  tool: 'calendar.mutate',
  run: async (ctx, proposal) => {
    const eventId = readString(proposal.arguments, 'eventId')
    const kind = readString(proposal.arguments, 'kind')
    const title = readString(proposal.arguments, 'title')
    const note = readString(proposal.arguments, 'note')
    const startsOn = readString(proposal.arguments, 'startsOn')
    const endsOn = readString(proposal.arguments, 'endsOn')
    const closesAt = readString(proposal.arguments, 'closesAt')
    const rawVisible = proposal.arguments.visibleToParents
    const visible = typeof rawVisible === 'boolean' ? rawVisible : null

    if (eventId === null) {
      if (kind === null || title === null || startsOn === null) {
        return { ok: false, error: 'That event is missing its kind, title or date' }
      }
      const id = uid('cal')
      const created = await ctx.caller.db.from('calendar_events').insert({
        id,
        kind: kind as 'closure' | 'early_close' | 'activity' | 'reminder',
        title,
        note: note ?? '',
        starts_on: startsOn,
        ends_on: endsOn,
        closes_at: closesAt,
        visible_to_parents: visible ?? true,
        created_by: ctx.caller.id,
      })
      if (created.error !== null) {
        return { ok: false, error: `Could not add that to the calendar: ${created.error.message}` }
      }
      return { ok: true, summary: `"${title}" is on the calendar.`, targets: [id] }
    }

    // Only the fields she was shown are written; anything omitted keeps its value.
    const patch: {
      kind?: 'closure' | 'early_close' | 'activity' | 'reminder'
      title?: string
      note?: string
      starts_on?: string
      ends_on?: string | null
      closes_at?: string | null
      visible_to_parents?: boolean
    } = {}
    if (kind !== null) patch.kind = kind as 'closure' | 'early_close' | 'activity' | 'reminder'
    if (title !== null) patch.title = title
    if (note !== null) patch.note = note
    if (startsOn !== null) patch.starts_on = startsOn
    if (endsOn !== null) patch.ends_on = endsOn
    if (closesAt !== null) patch.closes_at = closesAt
    if (visible !== null) patch.visible_to_parents = visible
    if (Object.keys(patch).length === 0) return { ok: false, error: 'There was nothing to change' }

    const done = await ctx.caller.db.from('calendar_events').update(patch).eq('id', eventId).select('id')
    if (done.error !== null) return { ok: false, error: `Could not change that event: ${done.error.message}` }
    if (done.data.length === 0) return { ok: false, error: 'That event no longer exists' }
    return { ok: true, summary: 'Calendar updated.', targets: [eventId] }
  },
}

/**
 * Saves or takes back one date's one-off change, mirroring `saveScheduleChange`
 * / `removeScheduleChange`. A date that already has a change keeps its row id
 * and gets new times; `updated_at` is restamped either way, so the family sees
 * an edited change as new, as from the console. No undo: taking it back is
 * another change she can ask for.
 */
const scheduleChangeExecutor: Executor = {
  tool: 'schedule.change',
  run: async (ctx, proposal) => {
    const childId = readString(proposal.arguments, 'childId')
    const childName = readString(proposal.arguments, 'childName') ?? 'That child'
    const date = readRealDate(proposal.arguments, 'date')
    const action = readString(proposal.arguments, 'action')
    const note = readString(proposal.arguments, 'note')?.slice(0, MAX_SCHEDULE_NOTE) ?? ''
    if (childId === null || date === null) return { ok: false, error: 'That change is missing the child or the date' }
    if (date < ctx.today) return { ok: false, error: `${prettyDate(date)} has already passed, so nothing was changed.` }

    if (action === 'remove') {
      const removed = await ctx.caller.db
        .from('child_schedule_changes')
        .delete()
        .eq('child_id', childId)
        .eq('date', date)
        .select('id')
      if (removed.error !== null) return { ok: false, error: `Could not take that change back: ${removed.error.message}` }
      return {
        ok: true,
        summary:
          removed.data.length === 0
            ? `${childName} was already on the usual schedule for ${prettyDate(date)}.`
            : `${childName} is back on the usual schedule for ${prettyDate(date)}.`,
        targets: removed.data.map((row) => row.id),
      }
    }

    let blocks: ScheduleBlock[]
    if (action === 'off') {
      blocks = []
    } else if (action === 'times') {
      const read = readBlocks(proposal.arguments.blocks)
      if (typeof read === 'string') return { ok: false, error: read }
      blocks = read
    } else {
      return { ok: false, error: 'That change does not say what to do' }
    }

    const existing = await ctx.caller.db
      .from('child_schedule_changes')
      .select('id')
      .eq('child_id', childId)
      .eq('date', date)
      .maybeSingle()
    if (existing.error !== null) return { ok: false, error: `Could not check that date: ${existing.error.message}` }

    const stamp = new Date().toISOString()
    let id: string
    if (existing.data !== null) {
      id = existing.data.id
      const updated = await ctx.caller.db
        .from('child_schedule_changes')
        .update({ blocks, note, updated_at: stamp })
        .eq('id', id)
        .select('id')
      if (updated.error !== null) return { ok: false, error: `Could not save that change: ${updated.error.message}` }
      if (updated.data.length === 0) return { ok: false, error: 'That change was removed meanwhile — ask again' }
    } else {
      id = uid('csc')
      const created = await ctx.caller.db.from('child_schedule_changes').insert({
        id,
        child_id: childId,
        date,
        blocks,
        note,
        created_by: ctx.caller.id,
        updated_at: stamp,
      })
      if (created.error !== null) return { ok: false, error: `Could not save that change: ${created.error.message}` }
    }

    return {
      ok: true,
      summary:
        blocks.length === 0
          ? `${childName} is down as not coming on ${prettyDate(date)}.`
          : `${childName} is down for ${formatDayBlocks(blocks, 'en-US')} on ${prettyDate(date)}.`,
      targets: [id],
    }
  },
}

/**
 * Saves or cancels a new weekly schedule from a date, mirroring
 * `saveSchedulePlan` / `removeSchedulePlan`: one per child per start date, so
 * saving on a date already planned replaces that plan in place.
 */
const schedulePlanExecutor: Executor = {
  tool: 'schedule.plan',
  run: async (ctx, proposal) => {
    const childId = readString(proposal.arguments, 'childId')
    const childName = readString(proposal.arguments, 'childName') ?? 'That child'
    const startsOn = readRealDate(proposal.arguments, 'startsOn')
    const cancel = proposal.arguments.cancel === true
    const note = readString(proposal.arguments, 'note')?.slice(0, MAX_SCHEDULE_NOTE) ?? ''
    if (childId === null || startsOn === null) return { ok: false, error: 'That schedule is missing the child or the start date' }

    if (cancel) {
      const removed = await ctx.caller.db
        .from('child_schedule_plans')
        .delete()
        .eq('child_id', childId)
        .eq('starts_on', startsOn)
        .select('id')
      if (removed.error !== null) return { ok: false, error: `Could not cancel it: ${removed.error.message}` }
      return {
        ok: true,
        summary:
          removed.data.length === 0
            ? `${childName} had no new schedule planned from ${prettyDate(startsOn)} any more.`
            : `Cancelled ${childName}'s new schedule from ${prettyDate(startsOn)}.`,
        targets: removed.data.map((row) => row.id),
      }
    }

    // Promotion folds a started plan into the profile and deletes it, so a plan
    // for a day already gone would never be seen again.
    if (startsOn < ctx.today) {
      return { ok: false, error: `${prettyDate(startsOn)} has already passed, so nothing was saved. Ask Ro again with a new date.` }
    }
    const week = readWeek(proposal.arguments.schedule)
    if (typeof week === 'string') return { ok: false, error: week }

    const existing = await ctx.caller.db
      .from('child_schedule_plans')
      .select('id')
      .eq('child_id', childId)
      .eq('starts_on', startsOn)
      .maybeSingle()
    if (existing.error !== null) return { ok: false, error: `Could not check that date: ${existing.error.message}` }

    const stamp = new Date().toISOString()
    let id: string
    if (existing.data !== null) {
      id = existing.data.id
      const updated = await ctx.caller.db
        .from('child_schedule_plans')
        .update({ schedule: week, note, updated_at: stamp })
        .eq('id', id)
        .select('id')
      if (updated.error !== null) return { ok: false, error: `Could not save that schedule: ${updated.error.message}` }
      if (updated.data.length === 0) return { ok: false, error: 'That planned schedule was removed meanwhile — ask again' }
    } else {
      id = uid('csp')
      const created = await ctx.caller.db.from('child_schedule_plans').insert({
        id,
        child_id: childId,
        starts_on: startsOn,
        schedule: week,
        note,
        created_by: ctx.caller.id,
        updated_at: stamp,
      })
      if (created.error !== null) return { ok: false, error: `Could not save that schedule: ${created.error.message}` }
    }

    return {
      ok: true,
      summary: `From ${prettyDate(startsOn)}, ${childName} is down for ${formatWeeklySchedule(week, 'en-US')}.`,
      targets: [id],
    }
  },
}

/** Records or updates one enquiry, mirroring `addLead` / `updateLead`. */
const leadExecutor: Executor = {
  tool: 'lead.mutate',
  run: async (ctx, proposal) => {
    const leadId = readString(proposal.arguments, 'leadId')
    const parentName = readString(proposal.arguments, 'parentName')
    const email = readString(proposal.arguments, 'email')
    const phone = readString(proposal.arguments, 'phone')
    const childAges = readString(proposal.arguments, 'childAges')
    const message = readString(proposal.arguments, 'message')
    const tourDate = readString(proposal.arguments, 'tourDate')
    const startDate = readString(proposal.arguments, 'startDate')
    // Checked again here: the stored proposal is JSON, not the value the tool saw.
    let schedule: WeeklySchedule | null = null
    const rawSchedule = proposal.arguments.schedule
    if (rawSchedule !== undefined && rawSchedule !== null) {
      const read = readWeek(rawSchedule)
      if (typeof read === 'string') return { ok: false, error: read }
      schedule = read
    }
    const status = readString(proposal.arguments, 'status')

    if (leadId === null) {
      if (parentName === null) return { ok: false, error: 'That enquiry has no parent name' }
      const id = uid('ld')
      const created = await ctx.caller.db.from('leads').insert({
        id,
        parent_name: parentName,
        email: email ?? '',
        phone: phone ?? '',
        child_ages: childAges ?? '',
        message: message ?? '',
        tour_date: tourDate,
        start_date: startDate,
        schedule,
        // The console's own default for a new lead.
        status: status ?? 'New inquiry',
      })
      if (created.error !== null) {
        return { ok: false, error: `Could not save that enquiry: ${created.error.message}` }
      }
      return { ok: true, summary: `Saved the enquiry from ${parentName}.`, targets: [id] }
    }

    const patch: {
      parent_name?: string
      email?: string
      phone?: string
      child_ages?: string
      message?: string
      tour_date?: string | null
      start_date?: string | null
      schedule?: WeeklySchedule
      status?: string
    } = {}
    if (parentName !== null) patch.parent_name = parentName
    if (email !== null) patch.email = email
    if (phone !== null) patch.phone = phone
    if (childAges !== null) patch.child_ages = childAges
    if (message !== null) patch.message = message
    if (tourDate !== null) patch.tour_date = tourDate
    if (startDate !== null) patch.start_date = startDate
    if (schedule !== null) patch.schedule = schedule
    if (status !== null) patch.status = status
    if (Object.keys(patch).length === 0) return { ok: false, error: 'There was nothing to change' }

    const done = await ctx.caller.db.from('leads').update(patch).eq('id', leadId).select('id')
    if (done.error !== null) return { ok: false, error: `Could not update that enquiry: ${done.error.message}` }
    if (done.data.length === 0) return { ok: false, error: 'That enquiry no longer exists' }
    return { ok: true, summary: 'Enquiry updated.', targets: [leadId] }
  },
}

/**
 * Shows or hides one document, mirroring `toggleDocVisibility`, and when the
 * proposal carries `audienceFamilyIds` (null = every family) sets who sees it,
 * mirroring `setDocumentAudience`. The families are re-checked here, not
 * trusted from the proposal: one may have been removed since she was asked.
 */
const documentExecutor: Executor = {
  tool: 'document.manage',
  run: async (ctx, proposal) => {
    const documentId = readString(proposal.arguments, 'documentId')
    const rawVisible = proposal.arguments.visibleToParents
    if (documentId === null || typeof rawVisible !== 'boolean') {
      return { ok: false, error: 'That change is missing the document or what to do with it' }
    }

    const changes: { visible_to_parents: boolean; audience_family_ids?: string[] | null; audience_changed_at?: string } = {
      visible_to_parents: rawVisible,
    }
    let audienceNote = ''

    if ('audienceFamilyIds' in proposal.arguments) {
      const raw: unknown = proposal.arguments.audienceFamilyIds
      let next: string[] | null
      if (raw === null) {
        next = null
      } else if (Array.isArray(raw) && raw.length > 0 && (raw as unknown[]).every((id) => typeof id === 'string')) {
        next = raw as string[]
      } else {
        return { ok: false, error: 'That change names no families to share the document with' }
      }

      const families = await ctx.caller.db.from('families').select('id, name')
      if (families.error !== null) return { ok: false, error: `Could not read the families: ${families.error.message}` }
      const names = new Map(families.data.map((family) => [family.id, family.name]))
      if (next !== null) {
        const gone = next.filter((id) => !names.has(id))
        if (gone.length > 0) return { ok: false, error: 'One of those families no longer exists, so nothing was changed' }
      }

      const before = await ctx.caller.db
        .from('documents')
        .select('audience_family_ids')
        .eq('id', documentId)
        .maybeSingle()
      if (before.error !== null) return { ok: false, error: `Could not read that document: ${before.error.message}` }
      if (before.data === null) return { ok: false, error: 'That document no longer exists' }

      changes.audience_family_ids = next
      if (audienceGrantsNewAccess(before.data.audience_family_ids, next, [...names.keys()])) {
        changes.audience_changed_at = new Date().toISOString()
      }
      audienceNote = next === null ? ' for every family' : ` for ${audienceLabel(next, names)}`
    }

    const done = await ctx.caller.db
      .from('documents')
      .update(changes)
      .eq('id', documentId)
      .select('id, title')
    if (done.error !== null) return { ok: false, error: `Could not change that: ${done.error.message}` }
    const row = done.data[0]
    if (row === undefined) return { ok: false, error: 'That document no longer exists' }
    return {
      ok: true,
      summary: rawVisible
        ? `"${row.title}" is visible to parents now${audienceNote}.`
        : `"${row.title}" is hidden from parents.`,
      targets: [documentId],
    }
  },
}

/** "Keep visible" on the admin Documents page, mirroring `toggleDocPinned`. */
const documentPinExecutor: Executor = {
  tool: 'document.pin',
  run: async (ctx, proposal) => {
    const documentId = readString(proposal.arguments, 'documentId')
    const rawKeep = proposal.arguments.keepVisible
    if (documentId === null || typeof rawKeep !== 'boolean') {
      return { ok: false, error: 'That change is missing the document or what to do with it' }
    }
    const done = await ctx.caller.db
      .from('documents')
      .update({ pinned: rawKeep })
      .eq('id', documentId)
      .select('id, title')
    if (done.error !== null) return { ok: false, error: `Could not change that: ${done.error.message}` }
    const row = done.data[0]
    if (row === undefined) return { ok: false, error: 'That document no longer exists' }
    return {
      ok: true,
      summary: rawKeep
        ? `"${row.title}" stays on your Documents page every week.`
        : `"${row.title}" is back in the week it was added.`,
      targets: [documentId],
    }
  },
}

/**
 * Records one payment, mirroring `recordPayment` in useStore.ts.
 *
 * The balance is read again here rather than trusted from the proposal: a payment
 * may have been recorded from the invoice page between her reading this card and
 * tapping it. If what is owed has dropped below the amount she approved, nothing
 * is written — recording a smaller figure than the one on the card would be
 * running something she did not approve, and recording the full one would
 * overpay the invoice. She is told the new balance and can ask again.
 *
 * No undo, deliberately, matching the console: §8's undo window is about sends,
 * and the invoice page has no way to remove a recorded payment either.
 */
const recordPaymentExecutor: Executor = {
  tool: 'payment.record',
  run: async (ctx, proposal) => {
    const invoiceId = readString(proposal.arguments, 'invoiceId')
    const amount = readAmount(proposal.arguments, 'amount')
    const method = readMethod(proposal.arguments, 'method')
    const reference = readString(proposal.arguments, 'reference') ?? ''
    if (invoiceId === null || amount === null || method === null) {
      return { ok: false, error: 'That payment is missing its invoice, amount or method' }
    }

    const invoice = await readInvoiceBalance(ctx, invoiceId)
    if (!invoice.ok) return { ok: false, error: invoice.error }
    if (!invoice.found) return { ok: false, error: 'That invoice no longer exists' }
    if (invoice.balance < amount) {
      return {
        ok: false,
        error:
          invoice.balance <= 0
            ? 'That invoice was paid in full in the meantime. Nothing was recorded.'
            : `Only ${money(invoice.balance)} is owed on it now, so I did not record ` +
              `${money(amount)}. Nothing was recorded — ask me again with the right amount.`,
      }
    }

    const id = uid('pay')
    const written = await ctx.caller.db.from('payments').insert({
      id,
      invoice_id: invoiceId,
      date: ctx.today,
      amount,
      method,
      ref: reference,
    })
    if (written.error !== null) {
      return { ok: false, error: `Could not record that payment: ${written.error.message}` }
    }

    const remaining = toCents(invoice.balance - amount)
    return {
      ok: true,
      summary:
        `Recorded ${money(amount)} by ${method} on ${invoiceId}. ` +
        (remaining <= 0.001 ? 'Paid in full.' : `${money(remaining)} still owed.`),
      targets: [invoiceId, id],
    }
  },
}

/**
 * Creates one invoice, mirroring `createInvoice` in useStore.ts as the Invoices
 * page's "New invoice" form calls it: the number from the database's own counter
 * first (migration 0015), then a plain insert — never an upsert, so an id that
 * somehow exists already is refused rather than overwriting an invoice.
 *
 * The lines, period and due date are the ones on the card, read back from the
 * proposal; the total is worked out again from those lines rather than trusted.
 * The family is checked again because it could have been removed while the card
 * waited. If the number is issued and the insert then fails, that number is
 * skipped — the same as the console, and harmless: numbers are never reused.
 *
 * No undo. Taking an invoice back is a deletion, and nothing in Ro deletes (§3).
 */
const createInvoiceExecutor: Executor = {
  tool: 'invoice.create',
  run: async (ctx, proposal) => {
    const pending = readPendingInvoice(proposal.arguments)
    if (typeof pending === 'string') return { ok: false, error: `That invoice could not be read back: ${pending}` }

    const family = await ctx.caller.db.from('families').select('id').eq('id', pending.familyId).maybeSingle()
    if (family.error !== null) return { ok: false, error: `Could not check that family: ${family.error.message}` }
    if (family.data === null) return { ok: false, error: `${pending.familyLabel} is no longer on file, so nothing was created.` }

    const issued = await ctx.caller.db.rpc('next_invoice_id')
    if (issued.error !== null) {
      return { ok: false, error: `Could not get an invoice number: ${issued.error.message}. Nothing was created.` }
    }
    const id = issued.data

    const written = await ctx.caller.db.from('invoices').insert({
      id,
      family_id: pending.familyId,
      period: pending.period,
      issued_at: ctx.today,
      due_date: pending.dueDate,
      amount: pending.amount,
      line_items: pending.lineItems,
      memo: pending.memo,
    })
    if (written.error !== null) {
      return { ok: false, error: `Could not create that invoice: ${written.error.message}` }
    }

    return {
      ok: true,
      summary: `${id} created — ${money(pending.amount)} to ${pending.familyLabel}, due ${prettyDate(pending.dueDate)}. It is in their portal now.`,
      targets: [id],
    }
  },
}

/**
 * Adds one family and its children, mirroring `addFamily` + `addChild` in
 * useStore.ts as the Families page's "Add family" dialog calls them.
 *
 * The email is checked again here, not trusted from the proposal: the same family
 * may have been added from the console, or by an approved enrollment, while the
 * card sat waiting.
 *
 * Family first, then the children, because each child row references it. If the
 * children fail, the family row is removed again — the same roll-back
 * `create-parent-login.ts` does — so a failure never leaves a family on file
 * without the children she was shown. The delete cascades to any child rows that
 * did land.
 *
 * No undo: §8's undo window covers sends, and deleting a family is a deletion,
 * which nothing in Ro does (§3).
 */
const addFamilyExecutor: Executor = {
  tool: 'family.add',
  run: async (ctx, proposal) => {
    const pending = readPendingFamily(proposal.arguments, ctx.today)
    if (typeof pending === 'string') return { ok: false, error: `That family could not be read back: ${pending}` }

    const clash = await ctx.caller.db
      .from('families')
      .select('name')
      .ilike('email', exactPattern(pending.email))
      .limit(1)
    if (clash.error !== null) return { ok: false, error: `Could not check for that family: ${clash.error.message}` }
    const existing = clash.data[0]
    if (existing !== undefined) {
      return { ok: false, error: `${existing.name} already uses ${pending.email}, so nothing was added.` }
    }

    const familyId = uid('fam')
    const created = await ctx.caller.db.from('families').insert({
      id: familyId,
      name: pending.name,
      primary_contact: pending.primaryContact,
      relation: pending.relation,
      email: pending.email,
      phone: pending.phone,
      address: pending.address,
      secondary: { name: '', relation: '', phone: '' },
      emergency: [],
      joined_at: ctx.today,
      notes: pending.notes,
      custom_weekly_rate: null,
    })
    if (created.error !== null) {
      return { ok: false, error: `Could not add that family: ${created.error.message}` }
    }

    const childIds: string[] = []
    if (pending.children.length > 0) {
      // The hue cycles on how many children exist, as the store's pickHue does.
      const counted = await ctx.caller.db.from('children').select('id', { count: 'exact', head: true })
      const offset = counted.error === null ? (counted.count ?? 0) : 0

      const rows = pending.children.map((child, index) => {
        const id = uid('chd')
        childIds.push(id)
        return {
          id,
          family_id: familyId,
          name: child.name,
          dob: child.dob,
          age_group: child.ageGroup,
          status: child.status,
          // Legacy free text, no longer written; the schedule replaces it.
          plan: '',
          schedule: child.schedule,
          start_date: child.startDate,
          teacher: DEFAULT_TEACHER,
          allergies: child.allergies,
          medications: child.medications,
          notes: child.notes,
          hue: pickHue(offset + index),
        }
      })
      const added = await ctx.caller.db.from('children').insert(rows)
      if (added.error !== null) {
        const rolledBack = await ctx.caller.db.from('families').delete().eq('id', familyId)
        return {
          ok: false,
          error:
            `Could not add the children: ${added.error.message}. ` +
            (rolledBack.error === null
              ? 'The family was taken back off too, so nothing is half-added.'
              : `The family itself did save and could not be removed (${rolledBack.error.message}) — ` +
                'check Families and delete it there.'),
        }
      }
    }

    const names = pending.children.map((child) => child.name)
    return {
      ok: true,
      summary:
        names.length === 0
          ? `${pending.name} added to Families.`
          : `${pending.name} added to Families, with ${names.join(' and ')}.`,
      targets: [familyId, ...childIds],
    }
  },
}

/**
 * The columns in `before` whose value on file is no longer what the card showed.
 * Empty means it is safe to write `after`.
 */
function movedSince(current: Record<string, unknown>, before: Record<string, unknown>): string[] {
  return Object.keys(before).filter((column) => canonical(current[column]) !== canonical(before[column]))
}

const MOVED =
  'changed in the console while this card was waiting, so nothing was saved — ask me again ' +
  'and I will start from what is on file now.'

/**
 * Changes an existing family, mirroring `updateFamily` as the family page's Edit
 * details dialog calls it — but writing only the columns on the card, and only if
 * each one still holds the value the card showed as "before" (see
 * ./tools/familyEdits.ts). The email is checked against other families again,
 * since one could have taken it while the card waited.
 *
 * No undo, matching the console; a wrong edit is put right with another edit.
 */
const updateFamilyExecutor: Executor = {
  tool: 'family.update',
  run: async (ctx, proposal) => {
    const familyId = readString(proposal.arguments, 'familyId')
    const familyLabel = readString(proposal.arguments, 'familyLabel') ?? 'That family'
    const before = readFamilyChanges(proposal.arguments.before)
    const after = readFamilyChanges(proposal.arguments.after)
    if (familyId === null || typeof before === 'string' || typeof after === 'string') {
      return { ok: false, error: 'That change could not be read back, so nothing was saved' }
    }
    if (Object.keys(after).length === 0) return { ok: false, error: 'That card had no changes on it' }

    const read = await ctx.caller.db.from('families').select('*').eq('id', familyId).maybeSingle()
    if (read.error !== null) return { ok: false, error: `Could not read that family: ${read.error.message}` }
    if (read.data === null) return { ok: false, error: `${familyLabel} is no longer on file, so nothing was saved.` }

    const moved = movedSince(read.data, before)
    if (moved.length > 0) return { ok: false, error: `${familyLabel}'s ${moved.join(', ')} ${MOVED}` }

    if (after.email !== undefined) {
      const clash = await familyUsingEmail(ctx, after.email, familyId)
      if (!clash.ok) return { ok: false, error: clash.error }
      if (clash.name !== null) return { ok: false, error: `${clash.name} already uses ${after.email}, so nothing was saved.` }
    }

    const patch: FamilyChanges = after
    const written = await ctx.caller.db.from('families').update(patch).eq('id', familyId)
    if (written.error !== null) return { ok: false, error: `Could not save those changes: ${written.error.message}` }

    return { ok: true, summary: `${familyLabel} updated.`, targets: [familyId] }
  },
}

/**
 * Changes an existing child, mirroring `updateChild` as the child page's Edit
 * details dialog calls it, under the same before-check as the family above. Never
 * touches the schedule or the family the child belongs to.
 */
const updateChildExecutor: Executor = {
  tool: 'child.update',
  run: async (ctx, proposal) => {
    const childId = readString(proposal.arguments, 'childId')
    const childLabel = readString(proposal.arguments, 'childLabel') ?? 'That child'
    const before = readChildChanges(proposal.arguments.before)
    const after = readChildChanges(proposal.arguments.after)
    if (childId === null || typeof before === 'string' || typeof after === 'string') {
      return { ok: false, error: 'That change could not be read back, so nothing was saved' }
    }
    if (Object.keys(after).length === 0) return { ok: false, error: 'That card had no changes on it' }

    const read = await ctx.caller.db.from('children').select('*').eq('id', childId).maybeSingle()
    if (read.error !== null) return { ok: false, error: `Could not read that child: ${read.error.message}` }
    if (read.data === null) return { ok: false, error: `${childLabel} is no longer on file, so nothing was saved.` }

    const moved = movedSince(read.data, before)
    if (moved.length > 0) return { ok: false, error: `${childLabel}'s ${moved.join(', ')} ${MOVED}` }

    const patch: ChildChanges = after
    const written = await ctx.caller.db.from('children').update(patch).eq('id', childId)
    if (written.error !== null) return { ok: false, error: `Could not save those changes: ${written.error.message}` }

    return { ok: true, summary: `${childLabel}'s details updated.`, targets: [childId] }
  },
}

/**
 * Unenrolls a family, mirroring "Unenroll family" on the family page: every
 * child on the card is set to 'unenrolled'. Each child must still be in this
 * family with the status the card showed, or nothing is saved — a child
 * re-enrolled or moved in the console while the card waited is not overwritten.
 * Nothing is deleted; parent logins are untouched. Undo is per child, by
 * setting the status back (child_update or the child's page).
 */
const unenrollFamilyExecutor: Executor = {
  tool: 'family.unenroll',
  run: async (ctx, proposal) => {
    const card = readUnenrollPayload(proposal.arguments)
    if (typeof card === 'string') return { ok: false, error: card }
    const ids = card.children.map((child) => child.id)

    const read = await ctx.caller.db.from('children').select('id, family_id, status').in('id', ids)
    if (read.error !== null) return { ok: false, error: `Could not read their children: ${read.error.message}` }
    const moved = card.children
      .filter((child) => {
        const now = read.data.find((row) => row.id === child.id)
        return now === undefined || now.family_id !== card.familyId || now.status !== child.status
      })
      .map((child) => child.name)
    if (moved.length > 0) return { ok: false, error: `${moved.join(', ')}: status ${MOVED}` }

    const written = await ctx.caller.db
      .from('children')
      .update({ status: 'unenrolled' })
      .in('id', ids)
      .eq('family_id', card.familyId)
      .select('id')
    if (written.error !== null) return { ok: false, error: `Could not unenroll them: ${written.error.message}` }
    if (written.data.length !== ids.length) {
      return { ok: false, error: `Only ${String(written.data.length)} of ${String(ids.length)} children were changed — check the family page.` }
    }

    const count = ids.length === 1 ? '1 child' : `${String(ids.length)} children`
    return { ok: true, summary: `${card.familyLabel} unenrolled (${count}).`, targets: ids }
  },
}

/**
 * Creates one parent login, through the same `createParentAccount` the console's
 * endpoint uses — so the auth user, the profile and the roll-back between them
 * are one implementation, not two.
 *
 * `secret` is the password she typed on the card. approval.ts has already checked
 * its length before claiming; it is handed to createParentAccount and to nothing
 * else, and no outcome below contains it.
 *
 * The family and the email are re-checked first: the family could have been
 * removed, or the email given to someone else from the console, while the card
 * waited. No undo — removing a login is a deletion, which nothing in Ro does.
 */
const createParentLoginExecutor: Executor = {
  tool: 'account.create',
  secret: LOGIN_SECRET,
  run: async (ctx, proposal, secret) => {
    if (secret === null) return { ok: false, error: 'No password was given, so no login was made.' }
    const pending = readPendingLogin(proposal.arguments)
    if (typeof pending === 'string') return { ok: false, error: pending }

    const family = await ctx.caller.db.from('families').select('id').eq('id', pending.familyId).maybeSingle()
    if (family.error !== null) return { ok: false, error: `Could not read that family: ${family.error.message}` }
    if (family.data === null) return { ok: false, error: 'That family is no longer on file, so no login was made.' }

    const taken = await emailInUse(ctx, pending.email)
    if (!taken.ok) return { ok: false, error: taken.error }
    if (taken.value) return { ok: false, error: `A login already uses ${pending.email}, so no new one was made.` }

    const created = await createParentAccount({
      familyId: pending.familyId,
      name: pending.name,
      email: pending.email,
      password: secret,
      preferredLanguage: pending.preferredLanguage,
    })
    if (!created.ok) return { ok: false, error: created.error }

    return {
      ok: true,
      summary:
        `${pending.name} can sign in to the ${pending.familyName} portal with ${pending.email}. ` +
        'No email went out — give them the login yourself.',
      targets: [created.id],
    }
  },
}

/**
 * Approves or declines one enrollment form, mirroring `approveEnrollment` /
 * `declineEnrollment` in useStore.ts.
 *
 * The order is the safety property, and it differs from the console's on purpose:
 *
 *  1. For an approval, the email is checked against existing families first —
 *     before anything is changed, so a clash costs nothing to back out of.
 *  2. The form is claimed: `pending` -> the decision, in one conditional update.
 *     Nothing matched means someone already decided it — in the console, or by a
 *     second tap — and nothing further runs. This is what stops one form
 *     becoming two families.
 *  3. Only then are the family and children written. If either fails, the
 *     family is removed (which cascades to any child rows that landed) and the
 *     form is put back to pending, so a failure never leaves a family on file
 *     for a form that still says it is waiting, or the reverse.
 *  4. The form is linked to the family it created.
 *
 * No undo: taking back an approval means deleting a family, and nothing in Ro
 * deletes (§3). A declined form stays declined, as it does in the console.
 */
const decideEnrollmentExecutor: Executor = {
  tool: 'enrollment.decide',
  run: async (ctx, proposal) => {
    const enrollmentId = readString(proposal.arguments, 'enrollmentId')
    const decision = readString(proposal.arguments, 'decision')
    if (enrollmentId === null || (decision !== 'approve' && decision !== 'decline')) {
      return { ok: false, error: 'That action is missing the form or the decision' }
    }
    const label = proposal.familyLabel.length > 0 ? proposal.familyLabel : 'That family'
    const stamp = new Date().toISOString()

    /** pending -> decided, or false when it was no longer pending. */
    const claim = async (status: 'approved' | 'declined'): Promise<boolean | string> => {
      const claimed = await ctx.caller.db
        .from('enrollments')
        .update({ status, reviewed_at: stamp })
        .eq('id', enrollmentId)
        .eq('status', 'pending')
        .select('id')
      if (claimed.error !== null) return `Could not update that form: ${claimed.error.message}`
      return claimed.data.length > 0
    }
    const alreadyDecided = async (): Promise<string> => {
      const current = await ctx.caller.db.from('enrollments').select('status').eq('id', enrollmentId).maybeSingle()
      if (current.error !== null || current.data === null) return 'That form no longer exists. Nothing was changed.'
      return `That form was already ${current.data.status}. Nothing was changed.`
    }

    if (decision === 'decline') {
      const claimed = await claim('declined')
      if (typeof claimed === 'string') return { ok: false, error: claimed }
      if (!claimed) return { ok: false, error: await alreadyDecided() }
      return {
        ok: true,
        summary: `Declined the form from ${label}. They have not been told — let them know yourself.`,
        targets: [enrollmentId],
      }
    }

    const snapshot = readEnrollmentSnapshot(proposal.arguments)
    if (typeof snapshot === 'string') {
      return { ok: false, error: `That form could not be read back: ${snapshot}. Nothing was changed.` }
    }

    const clash = await familyWithEmail(ctx, snapshot.email)
    if (!clash.ok) return { ok: false, error: clash.error }
    if (clash.value !== null) {
      return {
        ok: false,
        error: `${clash.value.name} already uses ${snapshot.email}, so the form was not approved.`,
      }
    }

    const claimed = await claim('approved')
    if (typeof claimed === 'string') return { ok: false, error: claimed }
    if (!claimed) return { ok: false, error: await alreadyDecided() }

    /** Step 3's back-out: the form returns to pending, as if never tapped. */
    const release = async (): Promise<string> => {
      const released = await ctx.caller.db
        .from('enrollments')
        .update({ status: 'pending', reviewed_at: null, created_family_id: null })
        .eq('id', enrollmentId)
      return released.error === null
        ? 'The form is back to waiting on you.'
        : `The form could not be put back to pending (${released.error.message}) — check Future Arrivals.`
    }

    const familyId = uid('fam')
    const created = await ctx.caller.db.from('families').insert({
      id: familyId,
      name: snapshot.familyName,
      primary_contact: snapshot.primaryContact,
      relation: snapshot.relation,
      email: snapshot.email,
      phone: snapshot.phone,
      address: snapshot.address,
      secondary: snapshot.secondary,
      emergency: snapshot.emergency,
      joined_at: ctx.today,
      notes: snapshot.notes,
      custom_weekly_rate: null,
    })
    if (created.error !== null) {
      return { ok: false, error: `Could not add the family: ${created.error.message}. ${await release()}` }
    }

    const childIds: string[] = []
    if (snapshot.children.length > 0) {
      const counted = await ctx.caller.db.from('children').select('id', { count: 'exact', head: true })
      const offset = counted.error === null ? (counted.count ?? 0) : 0
      const rows = snapshot.children.map((child, index) => {
        const id = uid('chd')
        childIds.push(id)
        return {
          id,
          family_id: familyId,
          name: child.name,
          dob: child.dob,
          age_group: child.ageGroup,
          status: 'active' as const,
          plan: child.plan,
          schedule: child.schedule,
          start_date: child.startDate.length > 0 ? child.startDate : null,
          teacher: DEFAULT_TEACHER,
          allergies: child.allergies,
          medications: child.medications,
          notes: child.notes,
          hue: pickHue(offset + index),
        }
      })
      const added = await ctx.caller.db.from('children').insert(rows)
      if (added.error !== null) {
        const removed = await ctx.caller.db.from('families').delete().eq('id', familyId)
        const familyNote =
          removed.error === null
            ? 'The family was taken back off the roster.'
            : `The family itself did save and could not be removed (${removed.error.message}) — check Families.`
        return {
          ok: false,
          error: `Could not add the children: ${added.error.message}. ${familyNote} ${await release()}`,
        }
      }
    }

    // The family exists and the form says approved; only the link between them is
    // left. A failure here is reported but not rolled back — undoing a complete,
    // correct enrollment over a missing cross-reference would be the worse outcome.
    const linked = await ctx.caller.db
      .from('enrollments')
      .update({ created_family_id: familyId })
      .eq('id', enrollmentId)
    const names = snapshot.children.map((child) => child.name)
    return {
      ok: true,
      summary:
        `Approved. ${snapshot.familyName} is on the roster` +
        (names.length > 0 ? ` with ${names.join(' and ')}` : '') +
        '. They have not been told and have no login yet — ask me to set one up.' +
        (linked.error === null ? '' : ' (The form could not be linked to the new family; everything else saved.)'),
      targets: [enrollmentId, familyId, ...childIds],
    }
  },
}

const executors: Executor[] = [
  saveRuleExecutor,
  retireRuleExecutor,
  sendMessageExecutor,
  sendAnnouncementExecutor,
  editAnnouncementExecutor,
  deleteAnnouncementExecutor,
  deleteThreadExecutor,
  attendanceExecutor,
  attendanceCorrectExecutor,
  dailyLogExecutor,
  calendarExecutor,
  scheduleChangeExecutor,
  schedulePlanExecutor,
  leadExecutor,
  documentExecutor,
  documentPinExecutor,
  recordPaymentExecutor,
  createInvoiceExecutor,
  addFamilyExecutor,
  updateFamilyExecutor,
  updateChildExecutor,
  unenrollFamilyExecutor,
  createParentLoginExecutor,
  decideEnrollmentExecutor,
  ...guestExecutors,
]

const byTool = new Map<string, Executor>(executors.map((executor) => [executor.tool, executor]))

/**
 * The executor for a proposed tool, or undefined.
 *
 * Undefined is a real case worth handling rather than asserting away: an audit
 * row outlives the code that wrote it, so a proposal made before a deploy can be
 * approved after one that no longer has that tool. Better to tell her the action
 * can no longer be run than to crash on her tap.
 */
export function findExecutor(tool: string): Executor | undefined {
  return byTool.get(tool)
}
