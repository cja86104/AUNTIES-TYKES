/**
 * Ro's read tools — plan §3's catalog, the read/query half.
 *
 * Every column list here is written out by hand, and by the owner's decision of
 * 2026-09-27 they are complete rather than minimized — see the header of
 * `../projection.ts` for what that decision was and what it trades away. The
 * lists stay explicit anyway: `select('*')` would silently widen a payload the
 * moment a migration adds a column, and these results go to third-party models.
 *
 * The queries run on the caller's own JWT, so the `admin_all` / `own_*` policies
 * decide what comes back — this file adds no family filtering of its own and
 * must not.
 *
 * Nothing in this file writes.
 */

import type { Contact, Incident, WeeklySchedule } from '../../../../src/types.js'
import { CHILD_STATUSES } from '../../../../src/lib/childStatus.js'
import { ENROLLED_STATUSES } from '../../../../src/lib/schedule.js'
import { expectedWords, loadDays, MAX_DAYS, notExpectedWords, scheduleWords } from '../schedules.js'
import { weekEndOf, weekOf, weekStartOf } from '../../../../src/lib/weeks.js'
import { DAYCARE_TIME_ZONE, daysSince, prettyDate, shiftDays, todayInZone } from '../clock.js'
import { AGE_GROUPS } from './families.js'
import {
  invoiceState,
  type AnnouncementBrief,
  type AttendanceBrief,
  type CalendarEventBrief,
  type ChildBrief,
  type DailyLogBrief,
  type DocumentBrief,
  type IncidentBrief,
  type EnrollmentBrief,
  type FamilyBrief,
  type InvoiceBrief,
  type PaymentBrief,
  type SettingsBrief,
  type ThreadBrief,
  type ThreadMessageBrief,
} from '../projection.js'
import {
  dbFailure,
  NO_ARGS,
  readBoolean,
  readDate,
  readEnum,
  readInt,
  readSearchTerm,
  readString,
  schema,
  type ToolContext,
  type ToolOutcome,
  type ToolSpec,
} from './kit.js'

/* ------------------------------- column lists ------------------------------ */
// Nothing is withheld: full contact details, dates of birth, allergies,
// medications and payment methods are all included, per the owner's decision.
// The one field that still needs care is the business's own phone/email in
// settings, which are seeded with the literal text 'TBD — add before launch';
// settings.get's description tells the model to treat those as unset rather
// than quoting a placeholder into a draft.

// prettier-ignore
const FAMILY_COLUMNS = 'id, name, primary_contact, relation, email, phone, address, secondary, emergency, joined_at, notes, custom_weekly_rate'
// prettier-ignore
const CHILD_COLUMNS = 'id, family_id, name, dob, age_group, status, plan, schedule, start_date, teacher, allergies, medications, notes'
const ATTENDANCE_COLUMNS = 'child_id, date, status, check_in, check_out, note'
const LOG_COLUMNS = 'id, child_id, date, meals, naps, potty, mood, activities, notes, author, attachments, incident'
const INVOICE_COLUMNS = 'id, family_id, period, issued_at, due_date, amount, memo'
const PAYMENT_COLUMNS = 'invoice_id, date, amount, method, ref'
const THREAD_COLUMNS = 'id, family_id, subject, updated_at'
const MESSAGE_COLUMNS = 'thread_id, from_role, author_name, at, body'
const DOCUMENT_COLUMNS = 'id, title, category, visible_to_parents, requires_ack, pinned, audience_family_ids, uploaded_at'
const ANNOUNCEMENT_COLUMNS = 'id, title, body, audience_family_id, date, attachment_file_name'
// prettier-ignore
const ENROLLMENT_COLUMNS = 'id, submitted_at, status, family_name, primary_contact, relation, email, phone, address, secondary, emergency, children, notes, acknowledged_handbook'
const CALENDAR_COLUMNS =
  'id, kind, title, note, starts_on, ends_on, closes_at, child_id, visible_to_parents'
// One unbroken literal: concatenating with `+` widens the type to `string`, and
// supabase-js needs the literal to infer the row shape it returns.
// prettier-ignore
const SETTINGS_COLUMNS = 'business_name, director, address, phone, email, hours, capacity, ratios, rate_full_time, rate_part_time, rate_drop_in, rate_registration_fee, rate_late_fee_per_minute, rate_sibling_discount_pct, policy_sick, policy_late_pickup, policy_holidays, policy_potty'

const MAX_ROWS = 200
const MAX_THREADS = 50
const MAX_ANNOUNCEMENTS = 30
/** How far back a daily-log search reads, newest first, and how many matches it returns. */
const LOG_SEARCH_ROWS = 1000
const MAX_LOG_MATCHES = 30

/* --------------------------------- mappers -------------------------------- */

interface FamilyRowShape {
  id: string
  name: string
  primary_contact: string
  relation: string
  email: string
  phone: string
  address: string
  secondary: Contact
  emergency: Contact[]
  joined_at: string
  notes: string
  custom_weekly_rate: number | null
}

function toFamilyBrief(row: FamilyRowShape): FamilyBrief {
  return {
    id: row.id,
    name: row.name,
    primaryContact: row.primary_contact,
    relation: row.relation,
    email: row.email,
    phone: row.phone,
    address: row.address,
    secondary: row.secondary,
    emergency: row.emergency,
    joinedAt: row.joined_at,
    notes: row.notes,
    customWeeklyRate: row.custom_weekly_rate,
  }
}

interface ChildRowShape {
  id: string
  family_id: string
  name: string
  dob: string
  age_group: string
  status: string
  plan: string
  schedule: WeeklySchedule | null
  start_date: string | null
  teacher: string
  allergies: string[]
  medications: string[]
  notes: string
}

function toChildBrief(row: ChildRowShape): ChildBrief {
  return {
    id: row.id,
    familyId: row.family_id,
    name: row.name,
    dob: row.dob,
    ageGroup: row.age_group,
    status: row.status,
    schedule: scheduleWords(row),
    startDate: row.start_date,
    teacher: row.teacher,
    allergies: row.allergies,
    medications: row.medications,
    notes: row.notes,
  }
}

interface InvoiceRowShape {
  id: string
  family_id: string
  period: string
  issued_at: string
  due_date: string
  amount: number
  memo: string
}

function toInvoiceBrief(
  row: InvoiceRowShape,
  payments: { amount: number }[],
  today: string,
): InvoiceBrief {
  const paid = payments.reduce((total, payment) => total + payment.amount, 0)
  const balance = Math.max(0, row.amount - paid)
  return {
    id: row.id,
    familyId: row.family_id,
    period: row.period,
    dueDate: row.due_date,
    issuedAt: row.issued_at,
    amount: row.amount,
    paid,
    balance,
    status: invoiceState(row.amount, payments, row.due_date, today),
    daysPastDue: daysSince(row.due_date),
    memo: row.memo,
  }
}

interface PaymentRowShape {
  invoice_id: string
  date: string
  amount: number
  method: string
  ref: string
}

function toPaymentBrief(row: PaymentRowShape): PaymentBrief {
  return { date: row.date, amount: row.amount, method: row.method, ref: row.ref }
}

/** Groups payment rows by invoice id. */
function groupPayments(rows: PaymentRowShape[]): Map<string, PaymentBrief[]> {
  const byInvoice = new Map<string, PaymentBrief[]>()
  for (const row of rows) {
    const list = byInvoice.get(row.invoice_id) ?? []
    list.push(toPaymentBrief(row))
    byInvoice.set(row.invoice_id, list)
  }
  return byInvoice
}

/* ---------------------------------- tools --------------------------------- */

/* --------------------------------- labels ---------------------------------- */
/**
 * Id-to-name maps, so no tool hands back a bare id.
 *
 * Both tables are tiny — a dozen families, a few dozen children — so this is one
 * cheap query that saves a model round per name. The alternative is what actually
 * happened in production: `attendance.today` returned `fam_…` ids, and the model
 * spent four consecutive rounds on `family.find` resolving them, ran out of
 * rounds, and answered nothing. A name the database can supply must never cost a
 * model call.
 */
async function familyLabels(ctx: ToolContext): Promise<Map<string, string>> {
  const families = await ctx.caller.db.from('families').select('id, name').limit(MAX_ROWS)
  if (families.error !== null) return new Map()
  return new Map(families.data.map((row) => [row.id, row.name]))
}

async function childLabels(ctx: ToolContext): Promise<Map<string, string>> {
  const children = await ctx.caller.db.from('children').select('id, name').limit(MAX_ROWS)
  if (children.error !== null) return new Map()
  return new Map(children.data.map((row) => [row.id, row.name]))
}

const familyFind: ToolSpec = {
  name: 'family_find',
  tier: 'read',
  description:
    'Find enrolled families by name. Searches the family name and the primary ' +
    "contact's name. Returns { matches: [] } when nothing matches — say you do not " +
    'have that family rather than guessing which one was meant.',
  parameters: schema(
    { query: { type: 'string', description: 'A family name or guardian name, or part of one' } },
    ['query'],
  ),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const query = readSearchTerm(args, 'query')
    if (query === null) return { ok: false, error: 'A search term is required' }

    // Two queries rather than one `.or()`: the or() filter is a mini-language
    // parsed from the query string, and this term comes from the model.
    const byName = await ctx.caller.db
      .from('families')
      .select(FAMILY_COLUMNS)
      .ilike('name', `%${query}%`)
      .limit(MAX_ROWS)
    if (byName.error !== null) return dbFailure('families', byName.error)

    const byContact = await ctx.caller.db
      .from('families')
      .select(FAMILY_COLUMNS)
      .ilike('primary_contact', `%${query}%`)
      .limit(MAX_ROWS)
    if (byContact.error !== null) return dbFailure('families', byContact.error)

    const seen = new Set<string>()
    const matches: FamilyBrief[] = []
    for (const row of [...byName.data, ...byContact.data]) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      matches.push(toFamilyBrief(row))
    }
    return { ok: true, data: { query, matches } }
  },
}

const familyGet: ToolSpec = {
  name: 'family_get',
  tier: 'read',
  description:
    'Everything on one family: their children, their invoices and their message ' +
    'threads. Takes a family id from family_find or roster_list. Returns ' +
    '{ found: false } when no family has that id.',
  parameters: schema({ familyId: { type: 'string' } }, ['familyId']),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const familyId = readString(args, 'familyId')
    if (familyId === null) return { ok: false, error: 'A familyId is required' }

    const family = await ctx.caller.db
      .from('families')
      .select(FAMILY_COLUMNS)
      .eq('id', familyId)
      .maybeSingle()
    if (family.error !== null) return dbFailure('that family', family.error)
    if (family.data === null) return { ok: true, data: { found: false, familyId } }

    const children = await ctx.caller.db
      .from('children')
      .select(CHILD_COLUMNS)
      .eq('family_id', familyId)
      .limit(MAX_ROWS)
    if (children.error !== null) return dbFailure('their children', children.error)

    const invoices = await ctx.caller.db
      .from('invoices')
      .select(INVOICE_COLUMNS)
      .eq('family_id', familyId)
      .order('due_date', { ascending: false })
      .limit(MAX_ROWS)
    if (invoices.error !== null) return dbFailure('their invoices', invoices.error)

    const invoiceIds = invoices.data.map((row) => row.id)
    let paymentsByInvoice = new Map<string, PaymentBrief[]>()
    if (invoiceIds.length > 0) {
      const payments = await ctx.caller.db
        .from('payments')
        .select(PAYMENT_COLUMNS)
        .in('invoice_id', invoiceIds)
      if (payments.error !== null) return dbFailure('their payments', payments.error)
      paymentsByInvoice = groupPayments(payments.data)
    }

    const threads = await ctx.caller.db
      .from('threads')
      .select(THREAD_COLUMNS)
      .eq('family_id', familyId)
      .order('updated_at', { ascending: false })
      .limit(MAX_THREADS)
    if (threads.error !== null) return dbFailure('their messages', threads.error)

    return {
      ok: true,
      data: {
        found: true,
        family: toFamilyBrief(family.data),
        children: children.data.map(toChildBrief),
        invoices: invoices.data.map((row) =>
          toInvoiceBrief(row, paymentsByInvoice.get(row.id) ?? [], ctx.today),
        ),
        threads: threads.data.map((row) => ({
          id: row.id,
          subject: row.subject,
          updatedAt: row.updated_at,
        })),
      },
    }
  },
}

/** roster_list's filter: everyone enrolled, one status, or everyone. */
const ROSTER_STATUSES = ['enrolled', ...CHILD_STATUSES, 'all'] as const

const rosterList: ToolSpec = {
  name: 'roster_list',
  tier: 'read',
  description:
    'The children on the roster, with the family each belongs to. Use this for ' +
    '"who is enrolled", age-group counts, or to resolve a child name to an id. ' +
    'status "enrolled" (the default) is everyone attending: active and summer_camp.',
  parameters: schema({
    status: { type: 'string', enum: ROSTER_STATUSES },
    ageGroup: { type: 'string', enum: AGE_GROUPS },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const status = readEnum(args, 'status', ROSTER_STATUSES, 'enrolled')
    const ageGroup = readEnum(
      args,
      'ageGroup',
      [...AGE_GROUPS, 'any'] as const,
      'any',
    )

    let query = ctx.caller.db.from('children').select(CHILD_COLUMNS).limit(MAX_ROWS)
    if (status === 'enrolled') query = query.in('status', ENROLLED_STATUSES)
    else if (status !== 'all') query = query.eq('status', status)
    if (ageGroup !== 'any') query = query.eq('age_group', ageGroup)

    const children = await query
    if (children.error !== null) return dbFailure('the roster', children.error)

    const families = await ctx.caller.db.from('families').select('id, name').limit(MAX_ROWS)
    if (families.error !== null) return dbFailure('families', families.error)
    const familyNames = new Map(families.data.map((row) => [row.id, row.name]))

    const roster = children.data.map((row) => ({
      ...toChildBrief(row),
      familyName: familyNames.get(row.family_id) ?? null,
    }))
    return { ok: true, data: { count: roster.length, children: roster } }
  },
}

const attendanceToday: ToolSpec = {
  name: 'attendance_today',
  tier: 'read',
  description:
    "The attendance sheet for a day (default today), worked out from each child's real " +
    'schedule — the same list the owner sees on the attendance page. `expected` is who ' +
    'is scheduled that day, with their times and where they are now (present, ' +
    'checked-out, absent, or not in yet); a split-day child who left between visits ' +
    'shows `returnsAt`. Anyone with a record that day is in `expected` even if not ' +
    'scheduled (a drop-in). `scheduleUnknown` means nobody ever entered their schedule: ' +
    'say you do not know whether they are coming — NEVER call them absent or off. ' +
    '`notScheduled` is who is not due that day, with the reason. `closed` is set when ' +
    'the daycare is closed. Use summary for "how many are here right now". Drop-in ' +
    'GUESTS, who are not enrolled, are never in here: check guest_list as well when she ' +
    'asks who is or was in the house.',
  parameters: schema({ date: { type: 'string', description: 'yyyy-MM-dd; defaults to today' } }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const date = readDate(args, 'date') ?? ctx.today

    const loaded = await loadDays(ctx, [date])
    if (typeof loaded === 'string') return { ok: false, error: `Could not read ${loaded}` }
    const day = loaded.days[0]
    if (day === undefined) return { ok: false, error: 'Could not build that day' }
    const { roster } = day
    const familyName = (familyId: string): string => loaded.familyNames.get(familyId) ?? ''
    const visitsOf = (childId: string): string[] =>
      loaded.visits
        .filter((visit) => visit.childId === childId && visit.date === date)
        .map((visit) => `${visit.checkIn.slice(0, 5)}–${visit.checkOut === null ? 'still here' : visit.checkOut.slice(0, 5)}`)

    return {
      ok: true,
      data: {
        date,
        closed: roster.closure ? roster.closure.title : null,
        earlyClose: roster.earlyClose,
        summary: {
          present: roster.counts.here,
          goneHome: roster.counts.gone,
          absent: roster.counts.absent,
          stillExpected: roster.counts.due,
          comingBackLater: roster.counts.returning,
          scheduleUnknown: roster.unscheduled.length,
          notScheduled: roster.notToday.length,
        },
        expected: roster.main.map((row) => ({
          childId: row.child.id,
          childName: row.child.name,
          familyId: row.child.familyId,
          familyName: familyName(row.child.familyId),
          scheduledTimes:
            row.day.state === 'expected' ? expectedWords(row.day) : `not scheduled (${notExpectedWords(row.day)}) — came in anyway`,
          status: row.phase === 'returning' ? 'between visits' : (row.record?.status ?? 'not in yet'),
          returnsAt: row.returnsAt ?? null,
          visits: visitsOf(row.child.id),
          note: row.record?.note ?? '',
        })),
        scheduleUnknown: roster.unscheduled.map((row) => ({
          childId: row.child.id,
          childName: row.child.name,
          familyName: familyName(row.child.familyId),
        })),
        notScheduled: roster.notToday.map((row) => ({
          childId: row.child.id,
          childName: row.child.name,
          reason: notExpectedWords(row.day),
        })),
      },
    }
  },
}

const scheduleForDate: ToolSpec = {
  name: 'schedule_for_date',
  tier: 'read',
  description:
    'Who is coming on a date, or one child\'s schedule over the coming days — for ' +
    '"who\'s here Thursday?", "is Ellie in on Saturday?", "what does next week look ' +
    'like?". Applies everything the attendance page does: weekly schedules, one-off ' +
    'changes, closures, early closes, a child\'s "not coming" calendar note, and new ' +
    'weekly schedules that start on a date. Give childId for one child (with their ' +
    'weekly schedule and any new one planned), or leave it out for everyone. ' +
    '"schedule unknown" means nobody entered it — say you do not know, never that ' +
    'they are off.',
  parameters: schema({
    date: { type: 'string', description: 'yyyy-MM-dd, the first day. Defaults to today' },
    days: { type: 'integer', description: `How many days from that date, 1-${String(MAX_DAYS)}. Default 1` },
    childId: { type: 'string', description: 'From roster_list. Omit for everyone' },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const first = readDate(args, 'date') ?? ctx.today
    const count = readInt(args, 'days', 1, MAX_DAYS, 1)
    const childId = readString(args, 'childId')
    const dates = Array.from({ length: count }, (_, index) => shiftDays(first, index))

    const loaded = await loadDays(ctx, dates)
    if (typeof loaded === 'string') return { ok: false, error: `Could not read ${loaded}` }

    if (childId !== null) {
      const child = loaded.children.find((entry) => entry.id === childId)
      if (child === undefined) return { ok: true, data: { found: false, childId } }
      const upcoming = await ctx.caller.db
        .from('child_schedule_plans')
        .select('starts_on, schedule, note')
        .eq('child_id', childId)
        .gt('starts_on', ctx.today)
        .order('starts_on', { ascending: true })
      if (upcoming.error !== null) return dbFailure('planned schedules', upcoming.error)
      return {
        ok: true,
        data: {
          found: true,
          childName: child.name,
          weeklyScheduleNow: scheduleWords(child),
          newWeeklySchedulesPlanned: upcoming.data.map((plan) => ({
            startsOn: plan.starts_on,
            schedule: scheduleWords({ schedule: plan.schedule, plan: '' }),
            note: plan.note,
          })),
          days: loaded.days.map(({ date, roster }) => {
            const row = [...roster.main, ...roster.unscheduled, ...roster.notToday].find((entry) => entry.child.id === childId)
            const dayLabel = prettyDate(date)
            if (row === undefined) return { date, day: dayLabel, coming: 'no', why: 'not active' }
            if (row.day.state === 'expected') return { date, day: dayLabel, coming: 'yes', times: expectedWords(row.day) }
            if (row.day.state === 'unscheduled') return { date, day: dayLabel, coming: 'unknown', why: 'schedule never entered' }
            return { date, day: dayLabel, coming: 'no', why: notExpectedWords(row.day) }
          }),
        },
      }
    }

    return {
      ok: true,
      data: {
        days: loaded.days.map(({ date, roster }) => ({
          date,
          day: prettyDate(date),
          closed: roster.closure ? roster.closure.title : null,
          earlyClose: roster.earlyClose,
          expected: roster.main
            .filter((row) => row.day.state === 'expected')
            .map((row) => ({ childId: row.child.id, childName: row.child.name, times: expectedWords(row.day) })),
          scheduleUnknown: roster.unscheduled.map((row) => row.child.name),
          notScheduled: roster.notToday.map((row) => ({ childName: row.child.name, why: notExpectedWords(row.day) })),
        })),
      },
    }
  },
}

const attendanceHistory: ToolSpec = {
  name: 'attendance_history',
  tier: 'read',
  description:
    "One child's recent attendance, most recent first. Use for questions about a " +
    'pattern — frequent absences, late pickups.',
  parameters: schema(
    {
      childId: { type: 'string' },
      days: { type: 'integer', description: 'How far back to look, 1-120. Default 30' },
    },
    ['childId'],
  ),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const childId = readString(args, 'childId')
    if (childId === null) return { ok: false, error: 'A childId is required' }
    const days = readInt(args, 'days', 1, 120, 30)

    const records = await ctx.caller.db
      .from('attendance')
      .select(ATTENDANCE_COLUMNS)
      .eq('child_id', childId)
      .gte('date', shiftDays(ctx.today, -days))
      .lte('date', ctx.today)
      .order('date', { ascending: false })
      .limit(MAX_ROWS)
    if (records.error !== null) return dbFailure('that attendance history', records.error)

    const history: AttendanceBrief[] = records.data.map((row) => ({
      childId: row.child_id,
      date: row.date,
      status: row.status,
      checkIn: row.check_in,
      checkOut: row.check_out,
      note: row.note,
    }))
    return { ok: true, data: { childId, days, count: history.length, records: history } }
  },
}

const dailyLogList: ToolSpec = {
  name: 'dailyLog_list',
  tier: 'read',
  description:
    'Daily logs, by date, by week or by child, or found by search. Use to check ' +
    "whether a log was written, or to read what went into one before drafting a parent's " +
    'message. Includes any incident / injury report and whether the family has ' +
    'confirmed reading it, and the names of attached photos and PDFs. Pass week (any ' +
    'date in it) for every log from that Monday-to-Sunday week, as the Daily Logs page ' +
    'shows a week — "this week" is the week containing today. Pass search to find logs ' +
    "by words in what was written, the incident, or the child's name, across every week; " +
    'combine it with week, date or childId to narrow. A search returns only the newest ' +
    'matches — count says how many matched.',
  parameters: schema({
    date: { type: 'string', description: 'yyyy-MM-dd. Defaults to today when no childId, week or search is given' },
    week: { type: 'string', description: 'yyyy-MM-dd, any day in the week wanted. Returns the whole Monday-Sunday week' },
    childId: { type: 'string' },
    days: { type: 'integer', description: 'With childId alone: how far back, 1-60. Default 14' },
    search: { type: 'string', description: "Words from the log or the child's name. Searches every week unless narrowed" },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const childId = readString(args, 'childId')
    const date = readDate(args, 'date')
    const days = readInt(args, 'days', 1, 60, 14)
    const week = readDate(args, 'week')
    const weekStart = week === null ? null : weekStartOf(week)
    const search = readSearchTerm(args, 'search')?.toLowerCase() ?? null

    let query = ctx.caller.db.from('daily_logs').select(LOG_COLUMNS)
    if (childId !== null) query = query.eq('child_id', childId)
    if (weekStart !== null) query = query.gte('date', weekStart).lte('date', weekEndOf(weekStart))
    else if (date !== null) query = query.eq('date', date)
    else if (search !== null) {
      // A search with nothing else to narrow it looks across every week.
    } else if (childId !== null) query = query.gte('date', shiftDays(ctx.today, -days)).lte('date', ctx.today)
    else query = query.eq('date', ctx.today)

    const readLimit = search === null ? MAX_ROWS : LOG_SEARCH_ROWS
    const logs = await query.order('date', { ascending: false }).limit(readLimit)
    if (logs.error !== null) return dbFailure('daily logs', logs.error)

    const childNames = await childLabels(ctx)

    // The same words the Daily Logs page searches: the child's name, every
    // section of the log, the activities and the incident description.
    const matched =
      search === null
        ? logs.data
        : logs.data.filter((row) =>
            `${childNames.get(row.child_id) ?? ''} ${row.meals} ${row.naps} ${row.potty} ${row.mood} ${row.notes} ${row.activities.join(' ')} ${row.incident?.description ?? ''}`
              .toLowerCase()
              .includes(search),
          )
    const rows = search === null ? matched : matched.slice(0, MAX_LOG_MATCHES)

    // Who has confirmed each incident, only for logs that have one.
    const incidentLogIds = rows.filter((row) => row.incident !== null).map((row) => row.id)
    const acksByLog = new Map<string, { profileId: string; version: string; at: string }[]>()
    const names = new Map<string, string>()
    if (incidentLogIds.length > 0) {
      const acks = await ctx.caller.db
        .from('incident_acknowledgements')
        .select('log_id, profile_id, incident_version, acknowledged_at')
        .in('log_id', incidentLogIds)
      if (acks.error !== null) return dbFailure('incident acknowledgements', acks.error)
      for (const ack of acks.data) {
        const list = acksByLog.get(ack.log_id) ?? []
        list.push({ profileId: ack.profile_id, version: ack.incident_version, at: ack.acknowledged_at })
        acksByLog.set(ack.log_id, list)
      }
      const profileIds = [...new Set(acks.data.map((a) => a.profile_id))]
      if (profileIds.length > 0) {
        const profiles = await ctx.caller.db.from('profiles').select('id, name').in('id', profileIds)
        if (profiles.error !== null) return dbFailure('parent names', profiles.error)
        for (const p of profiles.data) names.set(p.id, p.name)
      }
    }

    const briefIncident = (logId: string, incident: Incident): IncidentBrief => {
      const current = (acksByLog.get(logId) ?? []).filter((a) => a.version === incident.recordedAt)
      return {
        time: incident.time,
        location: incident.location,
        description: incident.description,
        injury: incident.injury,
        firstAid: incident.firstAid,
        witnessedBy: incident.witnessedBy,
        parentNotified: incident.parentNotified,
        acknowledgedBy: current.map((a) => ({ name: names.get(a.profileId) ?? 'a parent', at: a.at })),
        awaitingAcknowledgement: current.length === 0,
      }
    }

    const list: DailyLogBrief[] = rows.map((row) => ({
      id: row.id,
      childId: row.child_id,
      childName: childNames.get(row.child_id) ?? '',
      date: row.date,
      meals: row.meals,
      naps: row.naps,
      potty: row.potty,
      mood: row.mood,
      activities: row.activities,
      notes: row.notes,
      author: row.author,
      attachments: row.attachments.map((a) => a.fileName),
      incident: row.incident === null ? null : briefIncident(row.id, row.incident),
    }))
    if (search === null) return { ok: true, data: { count: list.length, logs: list } }
    return {
      ok: true,
      data: {
        count: matched.length,
        shown: list.length,
        // True when the search read as far back as it goes; older logs were not looked at.
        searchReachedLimit: logs.data.length === readLimit,
        logs: list,
      },
    }
  },
}

const invoiceList: ToolSpec = {
  name: 'invoice_list',
  tier: 'read',
  description:
    'Invoices with their real balances and status. Status is computed from ' +
    'payments and the due date, not stored — trust it over any memory of it. ' +
    'There is no payment processor: an invoice is a statement, and payments are ' +
    'recorded by the owner by hand.',
  parameters: schema({
    status: { type: 'string', enum: ['all', 'unpaid', 'overdue', 'paid'] },
    familyId: { type: 'string' },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const status = readEnum(args, 'status', ['all', 'unpaid', 'overdue', 'paid'] as const, 'all')
    const familyId = readString(args, 'familyId')

    let query = ctx.caller.db.from('invoices').select(INVOICE_COLUMNS)
    if (familyId !== null) query = query.eq('family_id', familyId)

    const invoices = await query.order('due_date', { ascending: false }).limit(MAX_ROWS)
    if (invoices.error !== null) return dbFailure('invoices', invoices.error)

    const invoiceIds = invoices.data.map((row) => row.id)
    let paymentsByInvoice = new Map<string, PaymentBrief[]>()
    if (invoiceIds.length > 0) {
      const payments = await ctx.caller.db
        .from('payments')
        .select(PAYMENT_COLUMNS)
        .in('invoice_id', invoiceIds)
      if (payments.error !== null) return dbFailure('payments', payments.error)
      paymentsByInvoice = groupPayments(payments.data)
    }

    const families = await ctx.caller.db.from('families').select('id, name').limit(MAX_ROWS)
    if (families.error !== null) return dbFailure('families', families.error)
    const familyNames = new Map(families.data.map((row) => [row.id, row.name]))

    const all = invoices.data.map((row) => ({
      ...toInvoiceBrief(row, paymentsByInvoice.get(row.id) ?? [], ctx.today),
      familyName: familyNames.get(row.family_id) ?? null,
    }))
    const filtered = status === 'all' ? all : all.filter((invoice) => invoice.status === status)

    return {
      ok: true,
      data: {
        status,
        count: filtered.length,
        totalOutstanding: filtered.reduce((total, invoice) => total + invoice.balance, 0),
        invoices: filtered,
      },
    }
  },
}

const invoiceGet: ToolSpec = {
  name: 'invoice_get',
  tier: 'read',
  description:
    'One invoice in full: its line items and the payments recorded against it. ' +
    'Returns { found: false } for an unknown id.',
  parameters: schema({ invoiceId: { type: 'string' } }, ['invoiceId']),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const invoiceId = readString(args, 'invoiceId')
    if (invoiceId === null) return { ok: false, error: 'An invoiceId is required' }

    const invoice = await ctx.caller.db
      .from('invoices')
      .select(`${INVOICE_COLUMNS}, line_items`)
      .eq('id', invoiceId)
      .maybeSingle()
    if (invoice.error !== null) return dbFailure('that invoice', invoice.error)
    if (invoice.data === null) return { ok: true, data: { found: false, invoiceId } }

    const payments = await ctx.caller.db
      .from('payments')
      .select(PAYMENT_COLUMNS)
      .eq('invoice_id', invoiceId)
      .order('date', { ascending: true })
    if (payments.error !== null) return dbFailure('its payments', payments.error)

    return {
      ok: true,
      data: {
        found: true,
        invoice: toInvoiceBrief(invoice.data, payments.data, ctx.today),
        lineItems: invoice.data.line_items,
        payments: payments.data.map(toPaymentBrief),
      },
    }
  },
}

const threadList: ToolSpec = {
  name: 'thread_list',
  tier: 'read',
  description:
    'Message threads, most recently active first. Read waitingOn literally: ' +
    '"owner" means the PARENT sent the last message and is waiting on a reply from ' +
    'her; "family" means she sent the last message and the parent has not written ' +
    'back. Never describe it the other way round — check waitingOn before saying ' +
    'who owes whom. awaitingReplyOnly filters to the threads where she owes a reply. ' +
    'Pass week (any date in it) for the conversations that had at least one message, ' +
    'from either side, in that Monday-to-Sunday week — the way the Messages page groups ' +
    'them; messagesThatWeek says how many. A conversation that went on for weeks shows ' +
    'in each of them. Read what was said with thread_get and the same week. Pass search to find ' +
    "conversations by words in the subject, the family's name, or any message from " +
    'either side, across every week.',
  parameters: schema({
    awaitingReplyOnly: { type: 'boolean' },
    week: { type: 'string', description: 'yyyy-MM-dd, any day in the week wanted' },
    search: { type: 'string', description: "Words from the subject, the family's name or any message" },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const awaitingOnly = readBoolean(args, 'awaitingReplyOnly', false)
    const week = readDate(args, 'week')
    const weekStart = week === null ? null : weekStartOf(week)
    const search = readSearchTerm(args, 'search')
    const narrowing = weekStart !== null || search !== null

    const threads = await ctx.caller.db
      .from('threads')
      .select(THREAD_COLUMNS)
      .order('updated_at', { ascending: false })
      .limit(narrowing ? MAX_ROWS : MAX_THREADS)
    if (threads.error !== null) return dbFailure('message threads', threads.error)

    const familyNames = await familyLabels(ctx)
    let rows = threads.data
    /** With a week: how many messages each conversation had in it. */
    const weekCounts = new Map<string, number>()
    if (weekStart !== null) {
      // A day of slack on each side of the UTC bounds, then the exact daycare
      // week from each message's own time.
      const inWeek = await ctx.caller.db
        .from('thread_messages')
        .select('thread_id, at')
        .gte('at', `${shiftDays(weekStart, -1)}T00:00:00Z`)
        .lt('at', `${shiftDays(weekEndOf(weekStart), 2)}T00:00:00Z`)
        .limit(LOG_SEARCH_ROWS)
      if (inWeek.error !== null) return dbFailure("that week's messages", inWeek.error)
      for (const row of inWeek.data) {
        if (weekOf(row.at, DAYCARE_TIME_ZONE) !== weekStart) continue
        weekCounts.set(row.thread_id, (weekCounts.get(row.thread_id) ?? 0) + 1)
      }
      rows = rows.filter((row) => weekCounts.has(row.id))
    }
    if (search !== null) {
      // readSearchTerm leaves only letters, digits, spaces and ' . - so the
      // pattern carries no wildcard or filter syntax of its own.
      const hits = await ctx.caller.db
        .from('thread_messages')
        .select('thread_id')
        .ilike('body', `%${search}%`)
        .limit(LOG_SEARCH_ROWS)
      if (hits.error !== null) return dbFailure('message search', hits.error)
      const hitIds = new Set(hits.data.map((row) => row.thread_id))
      const q = search.toLowerCase()
      rows = rows.filter(
        (row) =>
          hitIds.has(row.id) ||
          row.subject.toLowerCase().includes(q) ||
          (familyNames.get(row.family_id) ?? '').toLowerCase().includes(q),
      )
    }
    rows = rows.slice(0, MAX_THREADS)
    if (rows.length === 0) return { ok: true, data: { count: 0, threads: [] } }

    const messages = await ctx.caller.db
      .from('thread_messages')
      .select('thread_id, from_role, at')
      .in(
        'thread_id',
        rows.map((row) => row.id),
      )
      .order('at', { ascending: false })
    if (messages.error !== null) return dbFailure('their messages', messages.error)

    // Ordered newest-first, so the first sighting of a thread is its last message.
    const latest = new Map<string, { role: 'admin' | 'parent'; at: string }>()
    for (const row of messages.data) {
      if (!latest.has(row.thread_id)) latest.set(row.thread_id, { role: row.from_role, at: row.at })
    }

    const all: ThreadBrief[] = rows.map((row) => {
      const last = latest.get(row.id)
      return {
        id: row.id,
        familyId: row.family_id,
        familyName: familyNames.get(row.family_id) ?? '',
        subject: row.subject,
        updatedAt: row.updated_at,
        lastFrom: last?.role ?? null,
        lastAt: last?.at ?? null,
        awaitingReply: last?.role === 'parent',
        waitingOn: last === undefined ? null : last.role === 'parent' ? 'owner' : 'family',
      }
    })
    const filtered = awaitingOnly ? all.filter((thread) => thread.awaitingReply) : all
    if (weekStart === null) return { ok: true, data: { count: filtered.length, threads: filtered } }
    return {
      ok: true,
      data: {
        week: { from: weekStart, to: weekEndOf(weekStart) },
        count: filtered.length,
        threads: filtered.map((thread) => ({ ...thread, messagesThatWeek: weekCounts.get(thread.id) ?? 0 })),
      },
    }
  },
}

const threadGet: ToolSpec = {
  name: 'thread_get',
  tier: 'read',
  description:
    'The messages in one thread, oldest first — so the LAST entry is the most ' +
    'recent. On each message, from: "admin" is her and from: "parent" is the ' +
    'family. Read this before drafting a reply so the draft answers what was ' +
    'actually asked, and check the last message before saying who spoke last. Pass ' +
    'week (any date in it) to read only the messages sent that Monday-to-Sunday week — ' +
    'use it for "what did they say last week".',
  parameters: schema(
    {
      threadId: { type: 'string' },
      limit: { type: 'integer', description: 'Most recent N messages, 1-50. Default 20' },
      week: { type: 'string', description: 'yyyy-MM-dd, any day in the week wanted' },
    },
    ['threadId'],
  ),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const threadId = readString(args, 'threadId')
    if (threadId === null) return { ok: false, error: 'A threadId is required' }
    const limit = readInt(args, 'limit', 1, 50, 20)
    const week = readDate(args, 'week')
    const weekStart = week === null ? null : weekStartOf(week)

    const thread = await ctx.caller.db
      .from('threads')
      .select(THREAD_COLUMNS)
      .eq('id', threadId)
      .maybeSingle()
    if (thread.error !== null) return dbFailure('that thread', thread.error)
    if (thread.data === null) return { ok: true, data: { found: false, threadId } }

    let messageQuery = ctx.caller.db.from('thread_messages').select(MESSAGE_COLUMNS).eq('thread_id', threadId)
    if (weekStart !== null) {
      // A day of slack on each side of the UTC bounds; the exact week is checked below.
      messageQuery = messageQuery
        .gte('at', `${shiftDays(weekStart, -1)}T00:00:00Z`)
        .lt('at', `${shiftDays(weekEndOf(weekStart), 2)}T00:00:00Z`)
    }
    const messages = await messageQuery.order('at', { ascending: false }).limit(weekStart === null ? limit : MAX_ROWS)
    if (messages.error !== null) return dbFailure('its messages', messages.error)

    const inScope =
      weekStart === null
        ? messages.data
        : messages.data.filter((row) => weekOf(row.at, DAYCARE_TIME_ZONE) === weekStart).slice(0, limit)
    const ordered: ThreadMessageBrief[] = inScope
      .map((row) => ({
        from: row.from_role,
        authorName: row.author_name,
        at: row.at,
        body: row.body,
      }))
      .reverse()

    return {
      ok: true,
      data: {
        found: true,
        threadId,
        familyId: thread.data.family_id,
        subject: thread.data.subject,
        messages: ordered,
      },
    }
  },
}

const documentList: ToolSpec = {
  name: 'document_list',
  tier: 'read',
  description:
    'Documents shared with families, which families can see each one (every ' +
    'family or only some), and how many families have acknowledged each one that ' +
    'requires it.',
  parameters: schema({ requiresAckOnly: { type: 'boolean' } }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const requiresAckOnly = readBoolean(args, 'requiresAckOnly', false)

    let query = ctx.caller.db.from('documents').select(DOCUMENT_COLUMNS)
    if (requiresAckOnly) query = query.eq('requires_ack', true)
    const documents = await query.order('uploaded_at', { ascending: false }).limit(MAX_ROWS)
    if (documents.error !== null) return dbFailure('documents', documents.error)
    if (documents.data.length === 0) return { ok: true, data: { count: 0, documents: [] } }

    const acks = await ctx.caller.db
      .from('document_acknowledgements')
      .select('document_id')
      .in(
        'document_id',
        documents.data.map((row) => row.id),
      )
    if (acks.error !== null) return dbFailure('acknowledgements', acks.error)

    const ackCounts = new Map<string, number>()
    for (const row of acks.data) {
      ackCounts.set(row.document_id, (ackCounts.get(row.document_id) ?? 0) + 1)
    }

    // Names for the families a document is limited to, so Ro can say who has it.
    const limitedTo = new Set(documents.data.flatMap((row) => row.audience_family_ids ?? []))
    const familyNames = new Map<string, string>()
    if (limitedTo.size > 0) {
      const named = await ctx.caller.db.from('families').select('id, name').in('id', [...limitedTo])
      if (named.error !== null) return dbFailure('families', named.error)
      for (const row of named.data) familyNames.set(row.id, row.name)
    }

    const list = documents.data.map((row) => {
      const brief: DocumentBrief & { acknowledgedBy: number } = {
        id: row.id,
        title: row.title,
        category: row.category,
        visibleToParents: row.visible_to_parents,
        requiresAck: row.requires_ack,
        keptVisible: row.pinned,
        audience:
          row.audience_family_ids === null
            ? 'all'
            : {
                familyIds: row.audience_family_ids.filter((id) => familyNames.has(id)),
                familyNames: row.audience_family_ids.flatMap((id) => {
                  const name = familyNames.get(id)
                  return name === undefined ? [] : [name]
                }),
              },
        uploadedAt: row.uploaded_at,
        acknowledgedBy: ackCounts.get(row.id) ?? 0,
      }
      return brief
    })
    return { ok: true, data: { count: list.length, documents: list } }
  },
}

const announcementList: ToolSpec = {
  name: 'announcement_list',
  tier: 'read',
  description:
    'Announcements already posted to families, newest first, each with the id you ' +
    'need to delete one. audience is "all" or the one family it went to, and ' +
    'audienceName says so in words. Pass search to narrow by words in the title, ' +
    'wording or attached file name, across every week. Pass week (any date in it) for ' +
    'the announcements posted that Monday-to-Sunday week, as the Messages page shows a ' +
    'week. Only the newest matches are returned — count says how many matched.',
  parameters: schema({
    search: { type: 'string', description: 'Words from the title, wording or attached file name' },
    week: { type: 'string', description: 'yyyy-MM-dd, any day in the week wanted' },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const search = readSearchTerm(args, 'search')?.toLowerCase() ?? null
    const week = readDate(args, 'week')
    const weekStart = week === null ? null : weekStartOf(week)

    const rows = await ctx.caller.db
      .from('announcements')
      .select(ANNOUNCEMENT_COLUMNS)
      .order('date', { ascending: false })
      .limit(MAX_ROWS)
    if (rows.error !== null) return dbFailure('announcements', rows.error)

    const familyNames = await familyLabels(ctx)
    const all = rows.data.map((row): AnnouncementBrief => ({
      id: row.id,
      title: row.title,
      body: row.body,
      audience: row.audience_family_id ?? 'all',
      audienceName:
        row.audience_family_id === null
          ? 'Every family'
          : (familyNames.get(row.audience_family_id) ?? 'One family'),
      postedOn: todayInZone(new Date(row.date)),
      attachmentFileName: row.attachment_file_name ?? null,
    }))
    const matched = all.filter(
      (entry) =>
        (search === null ||
          `${entry.title} ${entry.body} ${entry.attachmentFileName ?? ''}`.toLowerCase().includes(search)) &&
        (weekStart === null || weekStartOf(entry.postedOn) === weekStart),
    )
    const shown = matched.slice(0, MAX_ANNOUNCEMENTS)
    return { ok: true, data: { count: matched.length, shown: shown.length, announcements: shown } }
  },
}

const enrollmentList: ToolSpec = {
  name: 'enrollment_list',
  tier: 'read',
  description:
    'Enrollment submissions from the public form. Defaults to the pending ones, ' +
    'with how long each has been waiting. To approve or decline one, use ' +
    'enrollment_decide — and only once she has said which.',
  parameters: schema({
    status: { type: 'string', enum: ['pending', 'approved', 'declined', 'all'] },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const status = readEnum(
      args,
      'status',
      ['pending', 'approved', 'declined', 'all'] as const,
      'pending',
    )

    let query = ctx.caller.db.from('enrollments').select(ENROLLMENT_COLUMNS)
    if (status !== 'all') query = query.eq('status', status)
    const rows = await query.order('submitted_at', { ascending: true }).limit(MAX_ROWS)
    if (rows.error !== null) return dbFailure('enrollment submissions', rows.error)

    const list: EnrollmentBrief[] = rows.data.map((row) => ({
      id: row.id,
      submittedAt: row.submitted_at,
      status: row.status,
      familyName: row.family_name,
      primaryContact: row.primary_contact,
      relation: row.relation,
      email: row.email,
      phone: row.phone,
      address: row.address,
      secondary: row.secondary,
      emergency: row.emergency,
      // The children exactly as the parent typed them, dates of birth included.
      children: row.children,
      notes: row.notes,
      acknowledgedHandbook: row.acknowledged_handbook,
      daysWaiting: daysSince(row.submitted_at.slice(0, 10)),
    }))
    return { ok: true, data: { status, count: list.length, enrollments: list } }
  },
}

const calendarUpcoming: ToolSpec = {
  name: 'calendar_upcoming',
  tier: 'read',
  description:
    'Closures, early closes, activities and reminders the owner has put on the ' +
    'calendar, including anything still running. Birthdays are not on the ' +
    "calendar — work those out from each child's dob on roster_list.",
  parameters: schema({
    days: { type: 'integer', description: 'How far ahead, 1-120. Default 14' },
  }),
  execute: async (args, ctx): Promise<ToolOutcome> => {
    const days = readInt(args, 'days', 1, 120, 14)
    const end = shiftDays(ctx.today, days)

    // Bounded 30 days back so a multi-day event that began earlier and is still
    // running is caught, without walking the whole history.
    const events = await ctx.caller.db
      .from('calendar_events')
      .select(CALENDAR_COLUMNS)
      .gte('starts_on', shiftDays(ctx.today, -30))
      .lte('starts_on', end)
      .order('starts_on', { ascending: true })
      .limit(MAX_ROWS)
    if (events.error !== null) return dbFailure('the calendar', events.error)

    const childNames = await childLabels(ctx)
    const list: CalendarEventBrief[] = events.data
      .filter((row) => (row.ends_on ?? row.starts_on) >= ctx.today)
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        note: row.note,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        closesAt: row.closes_at,
        childId: row.child_id,
        childName: row.child_id === null ? null : (childNames.get(row.child_id) ?? null),
        visibleToParents: row.visible_to_parents,
      }))
    return { ok: true, data: { from: ctx.today, through: end, count: list.length, events: list } }
  },
}

const settingsGet: ToolSpec = {
  name: 'settings_get',
  tier: 'read',
  description:
    'The business settings: contact details, hours, capacity, ratios, the rate ' +
    'card and the policy text. Quote policy wording from here rather than ' +
    "paraphrasing it from memory. If a contact field reads 'TBD — add before " +
    "launch' it is an unfilled placeholder, not real contact information — say it " +
    'is not set yet and never put that text in a draft.',
  parameters: NO_ARGS,
  execute: async (_args, ctx): Promise<ToolOutcome> => {
    const row = await ctx.caller.db
      .from('settings')
      .select(SETTINGS_COLUMNS)
      .eq('id', 1)
      .maybeSingle()
    if (row.error !== null) return dbFailure('the settings', row.error)
    if (row.data === null) return { ok: true, data: { found: false } }

    const settings: SettingsBrief = {
      businessName: row.data.business_name,
      director: row.data.director,
      address: row.data.address,
      phone: row.data.phone,
      email: row.data.email,
      hours: row.data.hours,
      capacity: row.data.capacity,
      ratios: row.data.ratios,
      rates: {
        fullTime: row.data.rate_full_time,
        partTime: row.data.rate_part_time,
        dropIn: row.data.rate_drop_in,
        registrationFee: row.data.rate_registration_fee,
        lateFeePerMinute: row.data.rate_late_fee_per_minute,
        siblingDiscountPct: row.data.rate_sibling_discount_pct,
      },
      policies: {
        sick: row.data.policy_sick,
        latePickup: row.data.policy_late_pickup,
        holidays: row.data.policy_holidays,
        potty: row.data.policy_potty,
      },
    }
    return { ok: true, data: { found: true, settings } }
  },
}

export const readTools: ToolSpec[] = [
  familyFind,
  familyGet,
  rosterList,
  attendanceToday,
  scheduleForDate,
  attendanceHistory,
  dailyLogList,
  invoiceList,
  invoiceGet,
  threadList,
  threadGet,
  documentList,
  announcementList,
  enrollmentList,
  calendarUpcoming,
  settingsGet,
]
