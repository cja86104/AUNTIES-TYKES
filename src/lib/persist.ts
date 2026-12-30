/**
 * The Supabase read/write layer behind the store.
 *
 * The store keeps its synchronous API and its in-memory cache; this module is
 * what fills that cache on sign-in and pushes changes back afterwards. Writes
 * are fire-and-forget from the caller's point of view — they reject, and the
 * store turns a rejection into an error toast.
 *
 * Every read here is additionally filtered by RLS on the server, so a parent
 * receives only their own family's rows no matter what this code asks for.
 */
import { supabase } from './supabase'
import {
  fromAnnouncement,
  fromAttendance,
  fromAttendanceVisit,
  fromCalendarEvent,
  fromChild,
  fromDailyLog,
  fromDocument,
  fromFamily,
  fromInvoice,
  fromLead,
  fromPayment,
  fromScheduleChange,
  fromSchedulePlan,
  fromSettings,
  fromThread,
  fromThreadMessage,
  toAnnouncement,
  toCalendarEvent,
  toChild,
  toDocument,
  toEnrollment,
  toFamily,
  toInvoice,
  toLead,
  toScheduleChange,
  toSchedulePlan,
  toSessionUser,
  toSettings,
  toThread,
  toWaitlistProspect,
  toAttendance,
  toAttendanceCorrection,
  toAttendanceVisit,
  toDailyLog,
  toGuestCorrection,
  toGuestDay,
  toGuestLog,
  toGuestPrivate,
  toIncidentAck,
} from './db'
import type { CorrectionEntryJson, CorrectionVisitJson } from './database.types'
import { guestLogOnFile, type GuestLogOnFile, type GuestLogSave, type GuestOnFile, type GuestSave } from './guestSave'
import type {
  Announcement,
  AttendanceCorrection,
  AttendanceRecord,
  AttendanceVisit,
  CalendarEvent,
  Child,
  DailyLog,
  DocumentAck,
  DocumentRecord,
  GuestCorrection,
  GuestDay,
  GuestLog,
  GuestPrivate,
  IncidentAck,
  EnrollmentSubmission,
  Family,
  Invoice,
  Language,
  Lead,
  Payment,
  ScheduleChange,
  SchedulePlan,
  SessionUser,
  Settings,
  Thread,
  ThreadMessage,
  User,
  WaitlistProspect,
} from '../types'
import type { PaymentRow, SectionName, ThreadMessageRow } from './database.types'

/** Drop-in guests (migration 0032). A parent only receives entries shared with them, and never the last two. */
export interface GuestData {
  guestDays: GuestDay[]
  guestLogs: GuestLog[]
  guestPrivate: GuestPrivate[]
  guestCorrections: GuestCorrection[]
}

/** Everything the store caches, as hydrated from the database. */
export interface HydratedData {
  users: User[]
  families: Family[]
  children: Child[]
  attendance: AttendanceRecord[]
  /** One row per arrival/departure (migration 0020). A parent only receives their own children's (RLS). */
  attendanceVisits: AttendanceVisit[]
  attendanceCorrections: AttendanceCorrection[]
  dailyLogs: DailyLog[]
  invoices: Invoice[]
  documents: DocumentRecord[]
  announcements: Announcement[]
  threads: Thread[]
  enrollments: EnrollmentSubmission[]
  leads: Lead[]
  waitlist: WaitlistProspect[]
  calendarEvents: CalendarEvent[]
  /** One-off schedule changes. A parent only ever receives their own children's (RLS). */
  scheduleChanges: ScheduleChange[]
  /** Weekly patterns starting on a future date (0021). A parent only receives their own children's (RLS). */
  schedulePlans: SchedulePlan[]
  acknowledgements: DocumentAck[]
  incidentAcks: IncidentAck[]
  /** An Error when guests could not be read: the store says so, and everything else still loads. */
  guests: GuestData | Error
  /** Last time this person opened each section. Missing = never opened. */
  sectionViews: Partial<Record<SectionName, string>>
  settings: Settings | null
}

class SupabaseError extends Error {
  /** Set only when the database itself answered, so nothing was saved. Empty when the connection failed. */
  readonly code: string

  constructor(message: string, code = '') {
    super(message)
    this.code = code
  }
}

/** Unwrap a PostgREST result, turning `{ error }` into a thrown error. */
async function run<T>(
  query: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>,
): Promise<NonNullable<T>> {
  const { data, error } = await query
  if (error) throw new SupabaseError(error.message, error.code)
  if (data === null || data === undefined) throw new SupabaseError('No data returned')
  return data
}

/** Group rows by a foreign key so parents can be assembled with their children. */
function groupBy<T, K extends string>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>()
  for (const row of rows) {
    const k = key(row)
    const existing = map.get(k)
    if (existing) existing.push(row)
    else map.set(k, [row])
  }
  return map
}

/* ---------------------------------- auth ---------------------------------- */

export async function signIn(email: string, password: string): Promise<SessionUser> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error || !data.user) {
    throw new SupabaseError('That email and password combination does not match our records.')
  }
  return loadProfile(data.user.id)
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw new SupabaseError(error.message)
}

async function loadProfile(userId: string): Promise<SessionUser> {
  const row = await run(supabase.from('profiles').select('*').eq('id', userId).single())
  return toSessionUser(row)
}

/**
 * Restore a signed-in user on page load. Returns null when there is no valid
 * session, which is the normal signed-out case rather than an error.
 */
export async function restoreSession(): Promise<SessionUser | null> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return null
  try {
    return await loadProfile(data.session.user.id)
  } catch {
    return null
  }
}

/* ---------------------------------- read ---------------------------------- */

/**
 * Guests are read on their own, and a failure is returned rather than thrown:
 * a problem with this one feature must not stop the owner or a family from
 * opening the rest of the app. The store reports it.
 */
async function readGuests(): Promise<GuestData | Error> {
  try {
    const [days, logs, details, corrections] = await Promise.all([
      run(supabase.from('guest_days').select('*')),
      run(supabase.from('guest_logs').select('*')),
      run(supabase.from('guest_private').select('*')),
      run(supabase.from('guest_corrections').select('*').order('corrected_at', { ascending: true })),
    ])
    return {
      guestDays: days.map(toGuestDay),
      guestLogs: logs.map(toGuestLog),
      guestPrivate: details.map(toGuestPrivate),
      guestCorrections: corrections.map(toGuestCorrection),
    }
  } catch (error) {
    return error instanceof Error ? error : new SupabaseError('Guests could not be read')
  }
}

export async function hydrateAll(): Promise<HydratedData> {
  const [
    profiles,
    families,
    children,
    attendance,
    attendanceVisits,
    attendanceCorrections,
    dailyLogs,
    invoices,
    payments,
    documents,
    acks,
    incidentAcks,
    announcements,
    threads,
    threadMessages,
    enrollments,
    leads,
    waitlist,
    calendarEvents,
    scheduleChanges,
    schedulePlans,
    guests,
    sectionViews,
    settings,
  ] = await Promise.all([
    run(supabase.from('profiles').select('*')),
    run(supabase.from('families').select('*')),
    run(supabase.from('children').select('*')),
    run(supabase.from('attendance').select('*')),
    run(supabase.from('attendance_visits').select('*')),
    run(supabase.from('attendance_corrections').select('*').order('corrected_at', { ascending: true })),
    run(supabase.from('daily_logs').select('*')),
    run(supabase.from('invoices').select('*')),
    run(supabase.from('payments').select('*')),
    run(supabase.from('documents').select('*')),
    run(supabase.from('document_acknowledgements').select('*')),
    run(supabase.from('incident_acknowledgements').select('*')),
    run(supabase.from('announcements').select('*')),
    // Ordered explicitly: PostgREST returns rows in no guaranteed order, and
    // groupBy below preserves whatever order it gets, so an unordered read
    // hands a thread its messages shuffled.
    run(supabase.from('threads').select('*').order('updated_at', { ascending: false })),
    run(supabase.from('thread_messages').select('*').order('at', { ascending: true })),
    run(supabase.from('enrollments').select('*')),
    run(supabase.from('leads').select('*')),
    run(supabase.from('waitlist_prospects').select('*')),
    run(supabase.from('calendar_events').select('*')),
    run(supabase.from('child_schedule_changes').select('*').order('date', { ascending: true })),
    run(supabase.from('child_schedule_plans').select('*').order('starts_on', { ascending: true })),
    readGuests(),
    run(supabase.from('section_views').select('*')),
    supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
  ])

  const paymentsByInvoice = groupBy<PaymentRow, string>(payments, (p) => p.invoice_id)
  const messagesByThread = groupBy<ThreadMessageRow, string>(threadMessages, (m) => m.thread_id)

  return {
    users: profiles.map(toSessionUser),
    families: families.map(toFamily),
    children: children.map(toChild),
    attendance: attendance.map(toAttendance),
    attendanceVisits: attendanceVisits.map(toAttendanceVisit),
    attendanceCorrections: attendanceCorrections.map(toAttendanceCorrection),
    dailyLogs: dailyLogs.map(toDailyLog),
    invoices: invoices.map((i) => toInvoice(i, paymentsByInvoice.get(i.id) ?? [])),
    documents: documents.map(toDocument),
    announcements: announcements.map(toAnnouncement),
    threads: threads.map((t) => toThread(t, messagesByThread.get(t.id) ?? [])),
    enrollments: enrollments.map(toEnrollment),
    leads: leads.map(toLead),
    waitlist: waitlist.map(toWaitlistProspect),
    calendarEvents: calendarEvents.map(toCalendarEvent),
    scheduleChanges: scheduleChanges.map(toScheduleChange),
    schedulePlans: schedulePlans.map(toSchedulePlan),
    acknowledgements: acks.map((a) => ({
      documentId: a.document_id,
      profileId: a.profile_id,
      acknowledgedAt: a.acknowledged_at,
    })),
    incidentAcks: incidentAcks.map(toIncidentAck),
    guests,
    sectionViews: Object.fromEntries(sectionViews.map((v) => [v.section, v.seen_at])),
    settings: settings.data ? toSettings(settings.data) : null,
  }
}

/**
 * Business info for the public site. `settings` is the one table anon may read
 * (see the settings_readable policy), because the footer, Contact and FAQ all
 * render it before anyone signs in.
 */
export async function hydrateSettings(): Promise<Settings | null> {
  const { data, error } = await supabase.from('settings').select('*').eq('id', 1).maybeSingle()
  if (error) throw new SupabaseError(error.message)
  return data ? toSettings(data) : null
}

/* -------------------------------- realtime --------------------------------- */

/**
 * Listens for changes to any realtime-enabled table (see migration
 * 0012_realtime_publication.sql) and calls `onChange` once, debounced, after
 * a burst of writes settles.
 *
 * This is how a second open tab — an admin sending an announcement while a
 * family's portal tab sits open elsewhere, say — finds out without a manual
 * refresh. Realtime still runs each row through that table's own RLS SELECT
 * policy for the subscribing client's JWT before delivering it, so this never
 * surfaces a row the client could not already read with a plain query.
 *
 * Returns an unsubscribe function; call it on sign-out.
 */
export function subscribeToChanges(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined

  const debounced = (): void => {
    clearTimeout(timer)
    timer = setTimeout(onChange, 500)
  }

  const channel = supabase
    .channel('db-changes')
    .on('postgres_changes', { event: '*', schema: 'public' }, debounced)
    .subscribe()

  return () => {
    clearTimeout(timer)
    void supabase.removeChannel(channel)
  }
}

export interface NewParentLogin {
  familyId: string
  name: string
  email: string
  password: string
  preferredLanguage: Language
}

/**
 * Creates a parent portal account through the server route.
 *
 * This cannot be done from the browser: creating a Supabase Auth user needs
 * the service-role key, which only the serverless function holds. The caller's
 * access token goes along so the server can confirm they are the owner.
 */
export async function createParentLogin(input: NewParentLogin): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new SupabaseError('Your session has expired — sign in again.')

  const response = await fetch('/api/create-parent-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    throw new SupabaseError(body?.error ?? `Could not create the account (${String(response.status)})`)
  }
}

/* --------------------------------- write ---------------------------------- */

/**
 * Upserts rather than inserts throughout: the store has already applied the
 * change locally with a known id, so replaying the same write must not create
 * a duplicate row.
 */
export const persist = {
  family: (family: Family) => run(supabase.from('families').upsert(fromFamily(family)).select()),

  child: (child: Child) => run(supabase.from('children').upsert(fromChild(child)).select()),

  attendance: (record: AttendanceRecord) =>
    run(supabase.from('attendance').upsert(fromAttendance(record), { onConflict: 'child_id,date' }).select()),

  /** One arrival/departure. Upserted by id: closing a visit rewrites its own row only. */
  attendanceVisit: (visit: AttendanceVisit) =>
    run(supabase.from('attendance_visits').upsert(fromAttendanceVisit(visit)).select()),

  /**
   * Correct one day's times in a single transaction (migration 0028). The
   * database refuses it if the day changed since `expected` was read.
   */
  correctAttendanceDay: async (args: {
    childId: string
    date: string
    expected: CorrectionVisitJson[]
    visits: CorrectionVisitJson[]
    status: AttendanceRecord['status']
    note: string | null
    reason: string
    corrections: CorrectionEntryJson[]
  }): Promise<void> => {
    const { error } = await supabase.rpc('correct_attendance_day', {
      p_child_id: args.childId,
      p_date: args.date,
      p_expected: args.expected,
      p_visits: args.visits,
      p_status: args.status,
      p_note: args.note,
      p_reason: args.reason,
      p_corrections: args.corrections,
    })
    if (error) throw new SupabaseError(error.message)
  },

  /**
   * Adds (`expectedVersion` null) or edits one guest in a single transaction
   * (migration 0032). Refused with `guest_changed` when the entry has been
   * saved by someone else since it was read.
   */
  guest: (args: GuestSave) =>
    run(
      supabase.rpc('save_guest', {
        p_id: args.id,
        p_expected_version: args.expectedVersion,
        p_guest: args.guest,
        p_private: args.details,
        p_reason: args.reason,
      }),
    ),

  /** One guest as it is on file right now, in the shape a save sends; null when there is none. */
  readGuest: async (id: string): Promise<GuestOnFile | null> => {
    const [days, details] = await Promise.all([
      run(supabase.from('guest_days').select('*').eq('id', id)),
      run(supabase.from('guest_private').select('*').eq('guest_id', id)),
    ])
    const [dayRow, ownRow] = [days[0], details[0]]
    if (!dayRow) return null
    const day = toGuestDay(dayRow)
    const own = ownRow && toGuestPrivate(ownRow)
    return {
      version: day.version,
      guest: {
        name: day.name,
        date: day.date,
        checkIn: day.checkIn,
        checkOut: day.checkOut,
        note: day.note,
        visible: day.visibleToParents,
        audience: day.audienceFamilyIds,
      },
      details: own
        ? {
            allergies: own.allergies,
            emergencyName: own.emergencyName,
            emergencyPhone: own.emergencyPhone,
            privateNote: own.privateNote,
            amount: own.amount,
            paidOn: own.paidOn,
            paidMethod: own.paidMethod,
          }
        : null,
    }
  },

  /** A guest's log, incident and sharing as they are on file right now; null when the guest is gone. */
  readGuestLog: async (guestId: string): Promise<GuestLogOnFile | null> => {
    const [days, logs, details] = await Promise.all([
      run(supabase.from('guest_days').select('*').eq('id', guestId)),
      run(supabase.from('guest_logs').select('*').eq('guest_id', guestId)),
      run(supabase.from('guest_private').select('*').eq('guest_id', guestId)),
    ])
    const [dayRow, logRow] = [days[0], logs[0]]
    if (!dayRow) return null
    return guestLogOnFile(toGuestDay(dayRow), logRow && toGuestLog(logRow), details[0]?.incident ?? null)
  },

  /**
   * A guest's log and incident, together or not at all. Refused when the log,
   * the incident or who can see the guest is not as `expected` (migration 0033).
   */
  guestLog: async (args: GuestLogSave, author: string): Promise<void> => {
    const { error } = await supabase.rpc('save_guest_log', {
      p_guest_id: args.guestId,
      p_log: args.log && { ...args.log, author },
      p_incident: args.incident,
      p_expected: args.expected,
    })
    if (error) throw new SupabaseError(error.message, error.code)
  },

  /** The guest's log, details and history go too: all are `on delete cascade`. */
  deleteGuest: (id: string) => run(supabase.from('guest_days').delete().eq('id', id).select()),

  readDailyLog: async (id: string): Promise<DailyLog | null> => {
    const [row] = await run(supabase.from('daily_logs').select('*').eq('id', id))
    return row ? toDailyLog(row) : null
  },

  dailyLog: (log: DailyLog, authorId: string | null) =>
    run(supabase.from('daily_logs').upsert(fromDailyLog(log, authorId)).select()),

  deleteDailyLog: (id: string) => run(supabase.from('daily_logs').delete().eq('id', id).select()),

  /**
   * The next invoice number, from the database's own counter (migration 0015).
   *
   * The browser must not work this out for itself. It used to — first by
   * counting invoices, which handed out a number already in use as soon as one
   * was deleted — and anything derived from the invoices that currently exist
   * reuses a number once the newest is deleted. The sequence behind this never
   * returns the same number twice. Owner only; the database refuses anyone else.
   */
  nextInvoiceId: () => run(supabase.rpc('next_invoice_id')),

  /**
   * A NEW invoice, and an insert on purpose — never an upsert. The id is a
   * human-facing number, so if one already in use ever arrives here the database
   * must refuse it. An upsert accepted it and replaced the existing invoice,
   * silently, which is how invoices were lost. Nothing edits an invoice after it
   * is issued, so there is no update path.
   */
  invoice: (invoice: Invoice) => run(supabase.from('invoices').insert(fromInvoice(invoice)).select()),

  deleteInvoice: (id: string) => run(supabase.from('invoices').delete().eq('id', id).select()),

  payment: (payment: Payment, invoiceId: string) =>
    run(supabase.from('payments').upsert(fromPayment(payment, invoiceId)).select()),

  document: (doc: DocumentRecord, uploadedById: string | null) =>
    run(supabase.from('documents').upsert(fromDocument(doc, uploadedById)).select()),

  deleteDocument: (id: string) => run(supabase.from('documents').delete().eq('id', id).select()),

  acknowledgement: (documentId: string, profileId: string) =>
    run(
      supabase
        .from('document_acknowledgements')
        .upsert({ document_id: documentId, profile_id: profileId })
        .select(),
    ),

  /** Insert-only on the server; a repeat tap for the same version is a no-op. */
  incidentAcknowledgement: (ack: IncidentAck) =>
    run(
      supabase
        .from('incident_acknowledgements')
        .upsert(
          { log_id: ack.logId, profile_id: ack.profileId, incident_version: ack.version },
          { onConflict: 'log_id,profile_id,incident_version', ignoreDuplicates: true },
        )
        .select(),
    ),

  announcement: (announcement: Announcement) =>
    run(supabase.from('announcements').upsert(fromAnnouncement(announcement)).select()),

  deleteAnnouncement: (id: string) => run(supabase.from('announcements').delete().eq('id', id).select()),

  thread: (thread: Thread) => run(supabase.from('threads').upsert(fromThread(thread)).select()),

  /** The messages go with it: thread_messages.thread_id is `on delete cascade`. */
  deleteThread: (id: string) => run(supabase.from('threads').delete().eq('id', id).select()),

  threadMessage: (message: ThreadMessage, threadId: string, authorId: string | null) =>
    run(supabase.from('thread_messages').upsert(fromThreadMessage(message, threadId, authorId)).select()),

  lead: (lead: Lead) => run(supabase.from('leads').upsert(fromLead(lead)).select()),

  /** Moves this person's "last looked at" marker for one section to now. */
  sectionView: (section: SectionName, profileId: string, seenAt: string) =>
    run(
      supabase
        .from('section_views')
        .upsert({ profile_id: profileId, section, seen_at: seenAt })
        .select(),
    ),

  calendarEvent: (event: CalendarEvent, createdBy: string | null) =>
    run(supabase.from('calendar_events').upsert(fromCalendarEvent(event, createdBy)).select()),

  deleteCalendarEvent: (id: string) =>
    run(supabase.from('calendar_events').delete().eq('id', id).select()),

  /**
   * One child, one date: `child_id, date` is unique, so saving a change for a
   * date that already has one replaces it rather than adding a second.
   */
  scheduleChange: (change: ScheduleChange, createdBy: string | null) =>
    run(
      supabase
        .from('child_schedule_changes')
        .upsert(fromScheduleChange(change, createdBy), { onConflict: 'child_id,date' })
        .select(),
    ),

  deleteScheduleChange: (id: string) =>
    run(supabase.from('child_schedule_changes').delete().eq('id', id).select()),

  /** One child, one start date (`child_id, starts_on` is unique): saving on a taken date replaces it. */
  schedulePlan: (plan: SchedulePlan, createdBy: string | null) =>
    run(
      supabase
        .from('child_schedule_plans')
        .upsert(fromSchedulePlan(plan, createdBy), { onConflict: 'child_id,starts_on' })
        .select(),
    ),

  deleteSchedulePlan: (id: string) => run(supabase.from('child_schedule_plans').delete().eq('id', id).select()),

  /**
   * Owner only (the database refuses anyone else). Folds every plan that has
   * started into its child's schedule, in one transaction, and returns how
   * many children changed. `today` is the daycare's date, not the database's.
   */
  promoteSchedulePlans: (today: string) => run(supabase.rpc('promote_due_schedule_plans', { today })),

  settings: (settings: Settings) => run(supabase.from('settings').upsert(fromSettings(settings)).select()),

  /** The public enrollment form: anon may insert, and cannot read back. */
  enrollment: (submission: EnrollmentSubmission) =>
    run(
      supabase
        .from('enrollments')
        .insert({
          id: submission.id,
          submitted_at: submission.submittedAt,
          status: submission.status,
          family_name: submission.familyName,
          primary_contact: submission.primaryContact,
          relation: submission.relation,
          email: submission.email,
          phone: submission.phone,
          address: submission.address,
          secondary: submission.secondary,
          emergency: submission.emergency,
          children: submission.children,
          notes: submission.notes,
          acknowledged_handbook: submission.acknowledgedHandbook,
        })
        .select(),
    ),

  enrollmentStatus: (id: string, status: EnrollmentSubmission['status'], createdFamilyId?: string) =>
    run(
      supabase
        .from('enrollments')
        .update({
          status,
          reviewed_at: new Date().toISOString(),
          created_family_id: createdFamilyId ?? null,
        })
        .eq('id', id)
        .select(),
    ),

  waitlist: async (list: WaitlistProspect[]) => {
    await run(supabase.from('waitlist_prospects').delete().neq('id', '').select())
    if (list.length === 0) return
    await run(
      supabase.from('waitlist_prospects').insert(
        list.map((p) => ({
          id: p.id,
          child_name: p.childName,
          age_group: p.ageGroup,
          requested: p.requested || null,
          family: p.family,
          note: p.note,
        })),
      ).select(),
    )
  },
}
