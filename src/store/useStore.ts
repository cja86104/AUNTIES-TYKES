import { create } from 'zustand'
import { uid, nowISO, nowTime, todayISO } from '../lib/helpers'
import {
  createParentLogin as createParentLoginRequest,
  hydrateAll,
  hydrateSettings,
  persist,
  restoreSession,
  signIn,
  signOut,
  subscribeToChanges,
} from '../lib/persist'
import type { SectionName } from '../lib/database.types'
import { sanitizeWeeklySchedule, sortedBlocks } from '../lib/schedule'
import { diffDay, problemMessage, summarizeDay, validateVisits, type VisitDraft } from '../lib/attendanceEdit'
import { audienceGrantsNewAccess, normalizeAudience } from '../lib/documentAudience'
import { guestProblem, guestProblemMessage } from '../lib/guests'
import {
  saveGuestLogSafely,
  saveGuestSafely,
  type GuestLogSave,
  type GuestSave,
  type SaveOutcome,
} from '../lib/guestSave'
import { saveDailyLogSafely } from '../lib/dailyLogSave'
import { createRefresher } from '../lib/refresher'
import { openVisit, visitsOn } from '../lib/visits'
import { clearViewUrls, removeDocumentFile } from '../lib/storage'
import type {
  Announcement,
  ApprovalResult,
  AttendanceCorrection,
  EnrollmentSubmission,
  NewChild,
  NewEnrollmentSubmission,
  NewFamily,
  PortalCredentials,
  User,
  AttendanceRecord,
  AttendanceVisit,
  CalendarEvent,
  Child,
  DailyLog,
  DocumentAck,
  IncidentAck,
  DocumentRecord,
  Family,
  GuestCorrection,
  GuestDay,
  GuestLog,
  GuestPrivate,
  Invoice,
  Language,
  Lead,
  LogAttachment,
  NewAnnouncement,
  NewCalendarEvent,
  NewDailyLog,
  NewDocument,
  NewInvoice,
  NewLead,
  ScheduleBlock,
  ScheduleChange,
  SchedulePlan,
  WeeklySchedule,
  NewPayment,
  NewThread,
  NewThreadMessage,
  NewToast,
  Policies,
  Rates,
  SessionUser,
  Settings,
  Thread,
  Toast,
  WaitlistProspect,
} from '../types'

/** Avatar gradients cycled through as children are added. */
const CHILD_HUES = [
  'from-[#3F8570] to-[#7DA0F0]',
  'from-[#D98B9B] to-[#8FE0C9]',
  'from-[#F5B942] to-[#F9D28A]',
  'from-[#E86A6A] to-[#F49C9C]',
  'from-[#8B6ED9] to-[#B49CEE]',
  'from-[#4FB0C6] to-[#8FD7E4]',
] as const

function pickHue(index: number): string {
  return CHILD_HUES[index % CHILD_HUES.length] ?? CHILD_HUES[0]
}

/** "peanuts, eggs" -> ["peanuts", "eggs"] */
function splitList(value: string): string[] {
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
}


/** The persisted slice of the store — everything that survives a reload. */
interface DataSlice {
  /** Profiles loaded from the database. Supabase Auth owns the credentials. */
  users: User[]
  enrollments: EnrollmentSubmission[]
  families: Family[]
  children: Child[]
  attendance: AttendanceRecord[]
  /**
   * One row per arrival and departure. `attendance` is the day summary built
   * from these: first arrival, latest departure, status.
   */
  attendanceVisits: AttendanceVisit[]
  /** The owner's private corrections to attendance times. Families never receive these (RLS, migration 0031). */
  attendanceCorrections: AttendanceCorrection[]
  dailyLogs: DailyLog[]
  /** Drop-in guests (migration 0032). A parent only holds the ones shared with their family. */
  guestDays: GuestDay[]
  guestLogs: GuestLog[]
  /** Owner only: price, contacts, incident. Families never receive these (RLS). */
  guestPrivate: GuestPrivate[]
  /** Owner only: her private history of changed guest times. */
  guestCorrections: GuestCorrection[]
  invoices: Invoice[]
  documents: DocumentRecord[]
  announcements: Announcement[]
  threads: Thread[]
  settings: Settings
  leads: Lead[]
  waitlist: WaitlistProspect[]
  /** Owner-authored calendar entries. Birthdays and due dates are derived. */
  calendarEvents: CalendarEvent[]
  /**
   * One-off changes to a child's schedule on one date, overriding the weekly
   * pattern. A parent only ever holds their own children's (RLS).
   */
  scheduleChanges: ScheduleChange[]
  /**
   * Weekly patterns that start on a future date. From that date the resolver
   * uses the plan; on the owner's next sign-in it is folded into the child.
   */
  schedulePlans: SchedulePlan[]
  /** Documents parents have acknowledged. A parent only ever sees their own. */
  acknowledgements: DocumentAck[]
  /** Parent acknowledgements of incident reports. A parent only ever sees their own. */
  incidentAcks: IncidentAck[]
  /**
   * When the signed-in person last opened each section. Anything stamped later
   * than this is new to them. Only ever holds the current user's markers —
   * RLS returns nobody else's.
   */
  sectionViews: Partial<Record<SectionName, string>>
}

export type LoginResult = { ok: true; user: SessionUser } | { ok: false; error: string }

/** What the owner asks for when correcting one day's times. */
export interface CorrectAttendanceInput {
  childId: string
  /** The day to correct, yyyy-MM-dd; today or earlier. */
  date: string
  /** The day's visits as they should be — the full set, not just what changed. */
  visits: VisitDraft[]
  /** What the day is when no visits remain: marked absent, or no record at all. */
  whenNone: 'absent' | 'expected'
  /** The day's note; leave undefined to keep the one on file. */
  note?: string
  /** The owner's private note, kept on the correction rows; families never see it. May be empty. */
  reason: string
}

export interface StoreState extends DataSlice {
  user: SessionUser | null
  toasts: Toast[]
  /**
   * False until bootstrap settles. Route guards must wait on this, or a
   * refresh would bounce a signed-in user to /login before their Supabase
   * session has been restored.
   */
  ready: boolean

  pushToast: (toast: NewToast) => void
  dismissToast: (id: string) => void

  /** Async in live mode — Supabase Auth is a round trip. */
  login: (email: string, password: string) => Promise<LoginResult>
  logout: () => void

  /**
   * Loads public settings, restores any Supabase session, and hydrates the
   * cache for a signed-in user. Call once on app start.
   */
  bootstrap: () => Promise<void>

  /** Opens a new visit. A no-op while a visit is already open: they are already here. */
  checkIn: (childId: string) => void
  /** Closes the open visit. Earlier visits that day are left exactly as they were. */
  checkOut: (childId: string) => void
  /**
   * Marks today absent. REFUSED, with a toast, once the child has any check-in
   * time today: recorded times are never erased. Returns whether it was applied.
   */
  markAbsent: (childId: string, note?: string) => boolean
  /**
   * Owner only: corrects one day's times — edit, add or remove visits, or
   * switch a day with none between absent and no record. Returns false (with a
   * toast, nothing changed) when the edit is not allowed or changes nothing.
   * Every change is kept as the owner's private correction record; families never see it.
   */
  correctAttendanceDay: (input: CorrectAttendanceInput) => boolean

  /**
   * Owner only: adds or edits a guest. Unlike the other actions this waits for
   * the database before the screen changes, because a guest carries a version
   * number and a price: neither may be shown as saved when it is not. Resolves
   * false (with a toast) when nothing was saved.
   */
  saveGuest: (input: GuestSave) => Promise<boolean>
  /** Owner only: checks a guest who is here today out, now. */
  checkOutGuest: (id: string) => Promise<boolean>
  /**
   * Owner only: writes a guest's log and incident, replacing what was there.
   * A null log leaves families nothing to see; both null removes the log.
   * Waits for the database, like `saveGuest`. Refused when the log, the incident
   * or who can see the guest is no longer what the form was opened from.
   * 'unsure' means it may have landed: delete no file it might list.
   */
  saveGuestLog: (args: GuestLogSave) => Promise<'saved' | 'refused' | 'unsure'>
  /** Owner only: removes a guest with their log, price, history and stored files. */
  deleteGuest: (id: string) => Promise<boolean>

  /**
   * Posts or updates one report, waiting for the database before the screen
   * changes. `opened` is the report as the form opened it, null for a new one;
   * `id` belongs to the form, so trying again never posts twice. "unsure" means
   * the connection dropped and it may have saved: delete no file it might list.
   */
  saveDailyLog: (input: { id: string; opened: DailyLog | null; log: NewDailyLog }) => Promise<'saved' | 'refused' | 'unsure'>
  /** Deletes a report, and only then its stored files. False when it may still be there. */
  deleteDailyLog: (id: string) => Promise<boolean>

  /**
   * Issues an invoice. Resolves to its number, or null if it could not be
   * created — in which case an error toast has already been raised and nothing
   * was added. Asynchronous because the number comes from the database first.
   */
  createInvoice: (invoice: NewInvoice) => Promise<string | null>
  recordPayment: (invoiceId: string, payment: NewPayment) => void
  deleteInvoice: (id: string) => void

  addDocument: (doc: NewDocument) => void
  deleteDocument: (id: string) => void
  toggleDocVisibility: (id: string) => void
  /** "Keep visible": pins a document to every week on the admin Documents page. */
  toggleDocPinned: (id: string) => void
  /**
   * Who sees a shared document: `null` = every family, else only these. Callers
   * validate with `normalizeAudience` first. Gives newly-included families the
   * "New" cue; changes nothing else about the document.
   */
  setDocumentAudience: (id: string, audience: string[] | null) => void
  acknowledgeDocument: (docId: string) => void
  /** The signed-in parent confirms they read the current version of a report's incident. */
  acknowledgeIncident: (logId: string) => void
  /**
   * Records that the signed-in person has now looked at a section, so its
   * "new" markers clear. Silent: no toast, and a failure must not interrupt
   * reading the page.
   */
  markSectionSeen: (section: SectionName) => void

  addAnnouncement: (announcement: NewAnnouncement) => void
  /**
   * Rewrites a posted announcement. Saving re-stamps it to now, so it moves
   * into this week and shows as New to families again.
   */
  updateAnnouncement: (id: string, changes: Omit<Announcement, 'id' | 'date'>) => void
  deleteAnnouncement: (id: string) => void
  sendThreadMessage: (threadId: string, message: NewThreadMessage) => void
  startThread: (thread: NewThread) => void
  deleteThread: (id: string) => void

  addFamily: (family: NewFamily) => string
  updateFamily: (id: string, patch: Partial<Family>) => void
  addChild: (child: NewChild) => string
  updateChild: (id: string, patch: Partial<Child>) => void

  submitEnrollment: (submission: NewEnrollmentSubmission) => string
  approveEnrollment: (id: string) => ApprovalResult | null
  declineEnrollment: (id: string) => void
  /**
   * Creates a parent portal account. The owner always chooses the password:
   * it is shown once and cannot be recovered, so a generated one that nobody
   * wrote down just means another phone call. Returns null when the email is
   * already in use.
   */
  createParentLogin: (
    familyId: string,
    name: string,
    email: string,
    password: string,
    preferredLanguage?: Language,
  ) => Promise<PortalCredentials | null>

  addLead: (lead: NewLead) => void
  updateLead: (id: string, patch: Partial<Lead>) => void

  setWaitlist: (list: WaitlistProspect[]) => void

  addCalendarEvent: (event: NewCalendarEvent) => string
  updateCalendarEvent: (id: string, patch: Partial<CalendarEvent>) => void
  deleteCalendarEvent: (id: string) => void

  /**
   * Sets one child's times for one date, replacing any change already on that
   * date. Empty `blocks` = not coming. Restamps `updatedAt`, so an edited change
   * shows as new to the family again.
   */
  saveScheduleChange: (change: { childId: string; date: string; blocks: ScheduleBlock[]; note: string }) => void
  /** Takes a one-off change away; the child is back on their weekly pattern that date. */
  removeScheduleChange: (id: string) => void

  /**
   * Sets a new weekly pattern starting on `startsOn`, replacing any plan already
   * starting that date. Restamps `updatedAt` so the family sees it as new.
   */
  saveSchedulePlan: (plan: { childId: string; startsOn: string; schedule: WeeklySchedule; note: string }) => void
  /** Cancels a planned weekly pattern before it starts. */
  removeSchedulePlan: (id: string) => void

  updateSettings: (patch: Partial<Settings>) => void
  updateRates: (patch: Partial<Rates>) => void
  updatePolicies: (patch: Partial<Policies>) => void

}

/** Live mode starts empty and fills from Supabase; nothing is seeded. */
const EMPTY_SETTINGS: Settings = {
  businessName: '',
  tagline: '',
  director: '',
  address: '',
  phone: '',
  email: '',
  hours: '',
  capacity: 0,
  ratios: '',
  rates: { fullTime: 0, partTime: 0, dropIn: 0, registrationFee: 0, lateFeePerMinute: 0, siblingDiscountPct: 0 },
  policies: { sick: '', latePickup: '', holidays: '', potty: '' },
}

const emptyData: DataSlice = {
  users: [],
  enrollments: [],
  families: [],
  children: [],
  attendance: [],
  attendanceVisits: [],
  attendanceCorrections: [],
  dailyLogs: [],
  guestDays: [],
  guestLogs: [],
  guestPrivate: [],
  guestCorrections: [],
  invoices: [],
  documents: [],
  announcements: [],
  threads: [],
  settings: EMPTY_SETTINGS,
  leads: [],
  waitlist: [],
  calendarEvents: [],
  scheduleChanges: [],
  schedulePlans: [],
  acknowledgements: [],
  incidentAcks: [],
  sectionViews: {},
}

export const useStore = create<StoreState>()((set, get) => {
  /**
   * Applies a change to the cache, then persists it.
   *
   * `sync` receives the post-update state so it can pick out the row that
   * changed and push only that. It is REQUIRED, not optional: an action that
   * updated the cache without writing through would look like it worked and
   * then vanish on the next reload, so the compiler refuses that shape
   * outright rather than leaving it to be caught in review.
   *
   * A failed write surfaces as a toast while the local change stays applied —
   * that is the trade-off of a write-through cache, and the reason every sync
   * failure is made visible.
   */
  const commit = (
    updater: (state: StoreState) => Partial<StoreState>,
    sync: (state: StoreState) => Promise<unknown>,
  ) => {
    set(updater)
    const state = get()
    void refresher.track(sync(state)).catch((error: unknown) => {
      get().pushToast({
        tone: 'error',
        title: 'That change did not save',
        description:
          error instanceof Error ? error.message : 'Check your connection and try again.',
      })
    })
  }

  /** Replace the cached slice with a fresh read from the database. */
  const refresher = createRefresher(hydrateAll, (data) => {
    set({
      users: data.users,
      families: data.families,
      children: data.children,
      attendance: data.attendance,
      attendanceVisits: data.attendanceVisits,
      attendanceCorrections: data.attendanceCorrections,
      dailyLogs: data.dailyLogs,
      invoices: data.invoices,
      documents: data.documents,
      announcements: data.announcements,
      threads: data.threads,
      enrollments: data.enrollments,
      leads: data.leads,
      waitlist: data.waitlist,
      calendarEvents: data.calendarEvents,
      scheduleChanges: data.scheduleChanges,
      schedulePlans: data.schedulePlans,
      acknowledgements: data.acknowledgements,
      incidentAcks: data.incidentAcks,
      sectionViews: data.sectionViews,
      // On a failure the guests already on screen stay; the toast below says why.
      ...(data.guests instanceof Error ? {} : data.guests),
      ...(data.settings ? { settings: data.settings } : {}),
    })
    if (data.guests instanceof Error && get().user?.role === 'admin') {
      get().pushToast({
        tone: 'error',
        title: 'Guests could not be loaded',
        description: `Everything else is up to date. ${data.guests.message}`,
      })
    }
  })
  const applyHydration = (): Promise<void> => refresher.refresh()

  /** After a guest write: show what the database now holds. The write itself is already safe. */
  const refreshAfterGuestWrite = async (): Promise<void> => {
    try {
      await applyHydration()
    } catch {
      get().pushToast({
        tone: 'info',
        title: 'Saved, but this page could not refresh',
        description: 'Reload the page to see the latest.',
      })
    }
  }

  /** Says plainly why a guest or a log was not saved. */
  const toastNotSaved = (title: string, outcome: SaveOutcome & { ok: false }): void => {
    get().pushToast({
      tone: 'error',
      title: outcome.certain ? title : 'That may not have saved',
      description: !outcome.certain
        ? 'The connection dropped. Check your signal and save again; it will not be added twice.'
        : outcome.why === 'changed'
          ? 'Someone changed it while you were writing. Copy anything you want to keep, close this and open it again.'
          : outcome.why === 'sharing'
            ? 'Who can see this guest changed while you were writing. Close this and open it again to see who would read it.'
            : outcome.message || 'Please try again.',
    })
  }

  /** Sends one guest save. Resolves true only when what she sent is what is on file. */
  const pushGuest = async (args: GuestSave): Promise<boolean> => {
    const outcome = await saveGuestSafely({ save: persist.guest, read: persist.readGuest }, args)
    if (!outcome.ok) {
      if (outcome.why === 'changed') await applyHydration().catch(() => undefined)
      toastNotSaved('The guest was not saved', outcome)
      return false
    }
    await refreshAfterGuestWrite()
    return true
  }

  /**
   * Owner only: folds weekly plans whose start date has arrived into the child
   * record, so the profile shows the schedule actually in force. Runs at
   * sign-in and on page load, before the data is read. A failure is shown but
   * not fatal: the resolver honours a started plan either way.
   */
  const promoteDuePlans = async (): Promise<void> => {
    if (get().user?.role !== 'admin') return
    try {
      await persist.promoteSchedulePlans(todayISO())
    } catch (error) {
      get().pushToast({
        tone: 'error',
        title: 'Could not apply a planned schedule',
        description: error instanceof Error ? error.message : 'It will be tried again next time you open the app.',
      })
    }
  }

  /**
   * Keeps this tab's cache in step with writes from any other signed-in tab —
   * another admin window, or a family's portal left open — by re-running
   * applyHydration() shortly after the database changes underneath it.
   *
   * Held as a plain closure variable, like `commit` and `applyHydration`
   * above: it is plumbing, not data a component should ever read or
   * re-render on.
   */
  let stopRealtime: (() => void) | null = null

  const startRealtime = (): void => {
    stopRealtime?.()
    stopRealtime = subscribeToChanges(() => {
      void applyHydration()
    })
  }

  /* ---- sync helpers: pick the row that changed out of the updated state ---- */

  const authorId = (state: StoreState): string | null => state.user?.id ?? null

  const syncAttendance = (state: StoreState, childId: string): Promise<unknown> => {
    const record = state.attendance.find((a) => a.childId === childId && a.date === todayISO())
    return record ? persist.attendance(record) : Promise.resolve()
  }

  return {
    ...emptyData,
    user: null,
    toasts: [],
    ready: false,

    /* ------------------------------- toasts ------------------------------- */
    pushToast: (toast) => {
      const id = uid('toast')
      set((s) => ({ toasts: [...s.toasts, { tone: 'success', ...toast, id }] }))
      setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4600)
    },
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    /* -------------------------------- auth -------------------------------- */
    login: async (email, password) => {
      try {
        const session = await signIn(email, password)
        set({ user: session })
        await promoteDuePlans()
        await applyHydration()
        startRealtime()
        return { ok: true, user: session }
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : 'That email and password combination does not match our records.',
        }
      }
    },
    logout: () => {
      stopRealtime?.()
      stopRealtime = null
      refresher.forget()
      // Clear the cache as well as the session. On a shared device the next
      // person to sign in must not inherit the previous family's data.
      set({ user: null, ...emptyData })
      clearViewUrls()
      void signOut().catch(() => {
        /* the local session is dropped either way */
      })
    },

    bootstrap: async () => {
      try {
        const settings = await hydrateSettings()
        if (settings) set({ settings })
        const session = await restoreSession()
        if (session) {
          set({ user: session })
          await promoteDuePlans()
          await applyHydration()
          startRealtime()
        }
      } catch (error) {
        get().pushToast({
          tone: 'error',
          title: 'Could not load your data',
          description:
            error instanceof Error ? error.message : 'Check your connection and reload the page.',
        })
      } finally {
        set({ ready: true })
      }
    },

    /* ----------------------------- attendance ----------------------------- */
    checkIn: (childId) => {
      const date = todayISO()
      if (openVisit(get().attendanceVisits, childId, date)) return
      const visit: AttendanceVisit = { id: uid('vis'), childId, date, checkIn: nowTime(), checkOut: null }
      commit(
        (s) => {
          const exists = s.attendance.find((a) => a.childId === childId && a.date === date)
          return {
            attendanceVisits: [...s.attendanceVisits, visit],
            attendance: exists
              ? s.attendance.map((a) =>
                  a.id === exists.id
                    ? // The day keeps its FIRST arrival; coming back sets status, not the time.
                      { ...a, checkIn: a.checkIn ?? visit.checkIn, checkOut: null, status: 'present' as const }
                    : a,
                )
              : [
                  { id: uid('att'), childId, date, checkIn: visit.checkIn, checkOut: null, status: 'present' as const, note: '' },
                  ...s.attendance,
                ],
          }
        },
        async (s) => {
          await syncAttendance(s, childId)
          await persist.attendanceVisit(visit)
        },
      )
    },

    checkOut: (childId) => {
      const date = todayISO()
      const time = nowTime()
      const open = openVisit(get().attendanceVisits, childId, date)
      const closed: AttendanceVisit | undefined = open ? { ...open, checkOut: time } : undefined
      commit(
        (s) => ({
          attendanceVisits: closed ? s.attendanceVisits.map((v) => (v.id === closed.id ? closed : v)) : s.attendanceVisits,
          attendance: s.attendance.map((a) =>
            a.childId === childId && a.date === date ? { ...a, checkOut: time, status: 'checked-out' as const } : a,
          ),
        }),
        async (s) => {
          await syncAttendance(s, childId)
          if (closed) await persist.attendanceVisit(closed)
        },
      )
    },

    markAbsent: (childId, note = 'Marked absent') => {
      const date = todayISO()
      const state = get()
      const record = state.attendance.find((a) => a.childId === childId && a.date === date)
      if (visitsOn(state.attendanceVisits, childId, date).length > 0 || (record?.checkIn ?? null) !== null) {
        state.pushToast({
          tone: 'error',
          title: 'Not marked absent',
          description: 'They already have check-in times today, and recorded times are never erased.',
        })
        return false
      }
      commit(
        (s) => {
          const exists = s.attendance.find((a) => a.childId === childId && a.date === date)
          if (exists) {
            return {
              attendance: s.attendance.map((a) =>
                a.id === exists.id ? { ...a, status: 'absent' as const, checkIn: null, checkOut: null, note } : a,
              ),
            }
          }
          return {
            attendance: [
              { id: uid('att'), childId, date, checkIn: null, checkOut: null, status: 'absent' as const, note },
              ...s.attendance,
            ],
          }
        },
        (s) => syncAttendance(s, childId),
      )
      return true
    },

    correctAttendanceDay: (input) => {
      const state = get()
      if (state.user?.role !== 'admin') {
        state.pushToast({ tone: 'error', title: 'Not allowed', description: 'Only the owner can correct attendance times.' })
        return false
      }
      const { childId, date } = input
      const hm = (time: string): string => time.slice(0, 5)
      const before: VisitDraft[] = visitsOn(state.attendanceVisits, childId, date).map((visit) => ({
        id: visit.id,
        checkIn: hm(visit.checkIn),
        checkOut: visit.checkOut === null ? null : hm(visit.checkOut),
      }))
      const after: VisitDraft[] = [...input.visits].sort((a, b) => (a.checkIn < b.checkIn ? -1 : a.checkIn > b.checkIn ? 1 : 0))
      const record = state.attendance.find((a) => a.childId === childId && a.date === date)

      const problems = validateVisits(after, before, { date, today: todayISO(), nowHHmm: nowTime() })
      const firstProblem = problems[0]
      if (firstProblem) {
        state.pushToast({ tone: 'error', title: 'Times not saved', description: problemMessage(firstProblem.code) })
        return false
      }

      const summary = summarizeDay(after, input.whenNone)
      const drafts = diffDay({ visits: before, status: record?.status ?? null }, { visits: after, status: summary.status })
      const noteChanged = input.note !== undefined && input.note !== (record?.note ?? '')
      if (drafts.length === 0 && !noteChanged) {
        state.pushToast({ tone: 'info', title: 'Nothing to change', description: 'These are the times already on file.' })
        return false
      }

      const reason = input.reason.trim()
      const correctedAt = nowISO()
      const corrections: AttendanceCorrection[] = drafts.map((draft) => ({
        ...draft,
        id: uid('cor'),
        childId,
        date,
        reason,
        correctedAt,
      }))

      commit(
        (s) => {
          const others = s.attendanceVisits.filter((v) => !(v.childId === childId && v.date === date))
          const rewritten: AttendanceVisit[] = after.map((v) => ({ id: v.id, childId, date, checkIn: v.checkIn, checkOut: v.checkOut }))
          const exists = s.attendance.find((a) => a.childId === childId && a.date === date)
          const attendance: AttendanceRecord[] = exists
            ? s.attendance.map((a) =>
                a.id === exists.id
                  ? {
                      ...a,
                      checkIn: summary.checkIn,
                      checkOut: summary.checkOut,
                      status: summary.status,
                      note: noteChanged ? (input.note ?? a.note) : a.note,
                    }
                  : a,
              )
            : [
                {
                  id: uid('att'),
                  childId,
                  date,
                  checkIn: summary.checkIn,
                  checkOut: summary.checkOut,
                  status: summary.status,
                  note: input.note ?? '',
                },
                ...s.attendance,
              ]
          return {
            attendanceVisits: [...others, ...rewritten],
            attendance,
            attendanceCorrections: [...s.attendanceCorrections, ...corrections],
          }
        },
        async () => {
          try {
            await persist.correctAttendanceDay({
              childId,
              date,
              expected: before,
              visits: after,
              status: summary.status,
              note: noteChanged ? (input.note ?? null) : null,
              reason,
              corrections: corrections.map((c) => ({
                id: c.id,
                kind: c.kind,
                visitId: c.visitId,
                beforeIn: c.beforeIn,
                beforeOut: c.beforeOut,
                afterIn: c.afterIn,
                afterOut: c.afterOut,
                beforeStatus: c.beforeStatus,
                afterStatus: c.afterStatus,
              })),
            })
          } catch (error) {
            // The local edit may now disagree with the database: put the real day back.
            await refresher.refresh({ evenIfWriting: true }).catch(() => undefined)
            const message = error instanceof Error ? error.message : ''
            throw new Error(
              message.includes('attendance_day_changed')
                ? 'This day changed while you were editing. Reopen it to see the latest.'
                : message || 'Check your connection and try again.',
            )
          }
        },
      )
      return true
    },

    /* -------------------------------- guests ------------------------------ */
    saveGuest: async (input) => {
      const state = get()
      if (state.user?.role !== 'admin') {
        state.pushToast({ tone: 'error', title: 'Not allowed', description: 'Only the owner can add or change a guest.' })
        return false
      }
      const before = input.expectedVersion === null ? null : (state.guestDays.find((g) => g.id === input.id) ?? null)
      const problem = guestProblem(input.guest, before, { today: todayISO(), nowHHmm: nowTime() })
      if (problem) {
        state.pushToast({ tone: 'error', title: 'The guest was not saved', description: guestProblemMessage(problem) })
        return false
      }
      return pushGuest(input)
    },
    checkOutGuest: async (id) => {
      const state = get()
      const guest = state.guestDays.find((g) => g.id === id)
      const cannot = !guest
        ? 'They are no longer on file.'
        : guest.checkOut !== null
          ? 'They are already checked out.'
          : guest.date !== todayISO()
            ? 'That was an earlier day. Use Edit to add the time they left.'
            : null
      if (state.user?.role !== 'admin' || !guest || cannot !== null) {
        state.pushToast({ tone: 'error', title: 'Not checked out', description: cannot ?? 'Only the owner can do that.' })
        return false
      }
      // If every family she chose has since been deleted, nobody can see this
      // entry any more: keep it that way rather than block the check-out.
      const audience = normalizeAudience(
        guest.audienceFamilyIds === null ? 'all' : 'some',
        guest.audienceFamilyIds ?? [],
        state.families.map((f) => f.id),
      )
      return pushGuest({
        id,
        expectedVersion: guest.version,
        guest: {
          name: guest.name,
          date: guest.date,
          checkIn: guest.checkIn,
          checkOut: nowTime(),
          note: guest.note,
          visible: guest.visibleToParents && audience.ok,
          audience: audience.ok ? audience.value : null,
        },
        details: null,
        reason: '',
      })
    },
    saveGuestLog: async (args) => {
      const state = get()
      if (state.user?.role !== 'admin') return 'refused'
      const author = state.user.name || state.settings.businessName
      const outcome = await saveGuestLogSafely(
        { save: (save) => persist.guestLog(save, author), read: persist.readGuestLog },
        args,
      )
      if (!outcome.ok) {
        if (outcome.why !== 'other') await applyHydration().catch(() => undefined)
        toastNotSaved('The guest log was not saved', outcome)
        return outcome.certain ? 'refused' : 'unsure'
      }
      await refreshAfterGuestWrite()
      return 'saved'
    },
    deleteGuest: async (id) => {
      const state = get()
      if (state.user?.role !== 'admin') return false
      let files: LogAttachment[]
      try {
        // Read fresh, so a photo added from another tab or phone goes too.
        const onFile = await persist.readGuestLog(id)
        files = onFile?.log?.attachments ?? state.guestLogs.find((l) => l.guestId === id)?.attachments ?? []
        // Already gone, perhaps from a try whose answer was lost: finish the job.
        if (onFile !== null) await persist.deleteGuest(id)
      } catch (error) {
        get().pushToast({
          tone: 'error',
          title: 'The guest may not have been deleted',
          description: `${error instanceof Error ? error.message : 'The connection dropped'}. Try again to make sure.`,
        })
        return false
      }
      for (const file of files) {
        void removeDocumentFile(file.storagePath).catch((error: unknown) => {
          get().pushToast({
            tone: 'error',
            title: 'The guest went, a file stayed',
            description: error instanceof Error ? error.message : `${file.fileName} could not be removed.`,
          })
        })
      }
      await refreshAfterGuestWrite()
      return true
    },

    /* ------------------------------ daily logs ---------------------------- */
    saveDailyLog: async ({ id, opened, log }) => {
      const state = get()
      if (state.user?.role !== 'admin') return 'refused'
      const report: DailyLog = {
        ...(opened ?? {
          author: state.user.name || state.settings.businessName,
          photos: [],
          attachments: [],
          incident: null,
          postedAt: nowISO(),
        }),
        ...log,
        id,
      }
      const outcome = await refresher.track(
        saveDailyLogSafely(
          { read: persist.readDailyLog, save: (row) => persist.dailyLog(row, authorId(state)) },
          report,
          opened,
        ),
      )
      if (!outcome.ok) {
        if (outcome.certain) await applyHydration().catch(() => undefined)
        toastNotSaved('The report was not saved', outcome)
        return outcome.certain ? 'refused' : 'unsure'
      }
      set((s) => ({
        dailyLogs: s.dailyLogs.some((l) => l.id === id)
          ? s.dailyLogs.map((l) => (l.id === id ? report : l))
          : [report, ...s.dailyLogs],
      }))
      return 'saved'
    },
    deleteDailyLog: async (id) => {
      const state = get()
      if (state.user?.role !== 'admin') return false
      let files: LogAttachment[]
      try {
        // Read fresh, so a photo added from another tab or phone goes too.
        const onFile = await persist.readDailyLog(id)
        files = (onFile ?? state.dailyLogs.find((l) => l.id === id))?.attachments ?? []
        // Already gone, perhaps from a try whose answer was lost: finish the job.
        if (onFile !== null) await refresher.track(persist.deleteDailyLog(id))
      } catch (error) {
        get().pushToast({
          tone: 'error',
          title: 'The report may not have been deleted',
          description: `${error instanceof Error ? error.message : 'The connection dropped'}. Try again to make sure.`,
        })
        return false
      }
      set((s) => ({ dailyLogs: s.dailyLogs.filter((l) => l.id !== id) }))
      for (const file of files) {
        void removeDocumentFile(file.storagePath).catch((error: unknown) => {
          get().pushToast({
            tone: 'error',
            title: 'The report went, a file stayed',
            description: error instanceof Error ? error.message : `${file.fileName} could not be removed.`,
          })
        })
      }
      return true
    },

    /* ------------------------------- invoices ----------------------------- */
    createInvoice: async (invoice) => {
      // The number first, from the database counter, and only then the invoice.
      // No fallback to a locally worked-out number: a guess that collides or
      // gets reused is the bug this replaces, so a failure here stops the
      // invoice rather than inventing an id for it.
      let id: string
      try {
        id = await persist.nextInvoiceId()
      } catch (error) {
        get().pushToast({
          tone: 'error',
          title: 'That invoice was not created',
          description:
            error instanceof Error
              ? `Could not get an invoice number: ${error.message}`
              : 'Could not get an invoice number. Check your connection and try again.',
        })
        return null
      }

      commit(
        (s) => ({
          invoices: [{ issuedAt: todayISO(), ...invoice, id, payments: [] }, ...s.invoices],
        }),
        (s) => {
          const created = s.invoices.find((i) => i.id === id)
          return created ? persist.invoice(created) : Promise.resolve()
        },
      )
      return id
    },
    recordPayment: (invoiceId, payment) =>
      commit(
        (s) => ({
          invoices: s.invoices.map((i) =>
            i.id === invoiceId
              ? { ...i, payments: [...i.payments, { date: todayISO(), ...payment, id: uid('pay') }] }
              : i,
          ),
        }),
        (s) => {
          const invoice = s.invoices.find((i) => i.id === invoiceId)
          const recorded = invoice?.payments[invoice.payments.length - 1]
          return recorded ? persist.payment(recorded, invoiceId) : Promise.resolve()
        },
      ),
    deleteInvoice: (id) =>
      commit(
        (s) => ({ invoices: s.invoices.filter((i) => i.id !== id) }),
        () => persist.deleteInvoice(id),
      ),

    /* ------------------------------ documents ----------------------------- */
    addDocument: (doc) =>
      commit(
        (s) => ({
        documents: [
          {
            category: 'Forms' as const,
            visibleToParents: false,
            uploadedBy: s.user?.name ?? "Auntie's Tykes",
            uploadedAt: nowISO(),
            url: '#',
            requiresAck: false,
            pinned: false,
            audienceFamilyIds: null,
            audienceChangedAt: null,
            ...doc,
            id: uid('doc'),
          },
          ...s.documents,
        ],
      }),
      (s) => {
        const created = s.documents[0]
        return created ? persist.document(created, authorId(s)) : Promise.resolve()
      },
      ),
    deleteDocument: (id) =>
      commit(
        (s) => ({ documents: s.documents.filter((d) => d.id !== id) }),
        () => persist.deleteDocument(id),
      ),
    toggleDocVisibility: (id) =>
      commit(
        (s) => ({
          documents: s.documents.map((d) => (d.id === id ? { ...d, visibleToParents: !d.visibleToParents } : d)),
        }),
        (s) => {
          const doc = s.documents.find((d) => d.id === id)
          return doc ? persist.document(doc, authorId(s)) : Promise.resolve()
        },
      ),
    toggleDocPinned: (id) =>
      commit(
        (s) => ({
          documents: s.documents.map((d) => (d.id === id ? { ...d, pinned: !d.pinned } : d)),
        }),
        (s) => {
          const doc = s.documents.find((d) => d.id === id)
          return doc ? persist.document(doc, authorId(s)) : Promise.resolve()
        },
      ),
    setDocumentAudience: (id, audience) =>
      commit(
        (s) => {
          const familyIds = s.families.map((f) => f.id)
          return {
            documents: s.documents.map((d) =>
              d.id === id
                ? {
                    ...d,
                    audienceFamilyIds: audience,
                    audienceChangedAt: audienceGrantsNewAccess(d.audienceFamilyIds, audience, familyIds)
                      ? nowISO()
                      : d.audienceChangedAt,
                  }
                : d,
            ),
          }
        },
        (s) => {
          const doc = s.documents.find((d) => d.id === id)
          return doc ? persist.document(doc, authorId(s)) : Promise.resolve()
        },
      ),
    acknowledgeDocument: (docId) =>
      commit(
        (s) => {
          const profileId = s.user?.id
          if (!profileId) return {}
          if (s.acknowledgements.some((a) => a.documentId === docId && a.profileId === profileId)) return {}
          return {
            acknowledgements: [...s.acknowledgements, { documentId: docId, profileId, acknowledgedAt: nowISO() }],
          }
        },
        (s) => {
          const id = s.user?.id
          return id ? persist.acknowledgement(docId, id) : Promise.resolve()
        },
      ),

    acknowledgeIncident: (logId) =>
      commit(
        (s) => {
          const version = s.dailyLogs.find((l) => l.id === logId)?.incident?.recordedAt
          const profileId = s.user?.id
          if (!version || !profileId) return {}
          const already = s.incidentAcks.some(
            (a) => a.logId === logId && a.profileId === profileId && a.version === version,
          )
          if (already) return {}
          return { incidentAcks: [...s.incidentAcks, { logId, profileId, version, acknowledgedAt: nowISO() }] }
        },
        (s) => {
          const version = s.dailyLogs.find((l) => l.id === logId)?.incident?.recordedAt
          const ack = s.incidentAcks.find(
            (a) => a.logId === logId && a.profileId === s.user?.id && a.version === version,
          )
          return ack ? persist.incidentAcknowledgement(ack) : Promise.resolve()
        },
      ),

    /* --------------------------- communications --------------------------- */
    markSectionSeen: (section) => {
      const profileId = authorId(get())
      if (!profileId) return
      const seenAt = nowISO()
      set((state) => ({ sectionViews: { ...state.sectionViews, [section]: seenAt } }))
      // Not routed through commit(): this is a side effect of reading a page,
      // not an edit the person made, so a failed write gets no error toast.
      void persist.sectionView(section, profileId, seenAt).catch(() => {
        /* the marker simply stays where it was; the page still works */
      })
    },

    addAnnouncement: (announcement) =>
      commit(
        (s) => ({
          announcements: [{ date: nowISO(), ...announcement, id: uid('an') }, ...s.announcements],
        }),
        (s) => {
          const created = s.announcements[0]
          return created ? persist.announcement(created) : Promise.resolve()
        },
      ),
    updateAnnouncement: (id, changes) => {
      const previousPath = get().announcements.find((a) => a.id === id)?.attachmentStoragePath
      commit(
        (s) => ({
          announcements: s.announcements.map((a) => (a.id === id ? { ...changes, id, date: nowISO() } : a)),
        }),
        async (s) => {
          const updated = s.announcements.find((a) => a.id === id)
          if (!updated) return
          await persist.announcement(updated)
          if (!previousPath || previousPath === updated.attachmentStoragePath) return
          // Row first, file second, as in deleteAnnouncement: once the row no
          // longer points at the old file, no family can reach it.
          await removeDocumentFile(previousPath).catch((error: unknown) => {
            get().pushToast({
              tone: 'error',
              title: 'The announcement saved, its old file stayed',
              description: error instanceof Error ? error.message : 'The replaced file could not be removed.',
            })
          })
        },
      )
    },
    deleteAnnouncement: (id) => {
      const attachmentPath = get().announcements.find((a) => a.id === id)?.attachmentStoragePath
      commit(
        (s) => ({ announcements: s.announcements.filter((a) => a.id !== id) }),
        async () => {
          await persist.deleteAnnouncement(id)
          if (!attachmentPath) return
          // Row first, file second: once the row is gone the storage read policy
          // (migration 0011) lets no family reach the object, so a file that
          // fails to delete here is an orphan nobody can open, not a leak.
          await removeDocumentFile(attachmentPath).catch((error: unknown) => {
            get().pushToast({
              tone: 'error',
              title: 'The announcement went, its file stayed',
              description: error instanceof Error ? error.message : 'The stored file could not be removed.',
            })
          })
        },
      )
    },
    sendThreadMessage: (threadId, message) =>
      commit(
        (s) => ({
          threads: s.threads.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  updatedAt: nowISO(),
                  messages: [...t.messages, { at: nowISO(), ...message, id: uid('msg') }],
                }
              : t,
          ),
        }),
        async (s) => {
          const thread = s.threads.find((t) => t.id === threadId)
          const sent = thread?.messages[thread.messages.length - 1]
          if (!thread || !sent) return
          // Thread first: its updatedAt drives the inbox ordering.
          await persist.thread(thread)
          await persist.threadMessage(sent, threadId, authorId(s))
        },
      ),
    startThread: (thread) =>
      commit(
        (s) => ({
          threads: [{ updatedAt: nowISO(), messages: [], ...thread, id: uid('thr') }, ...s.threads],
        }),
        async (s) => {
          const created = s.threads[0]
          if (!created) return
          // The thread row first: the message rows reference it. Persisting
          // only the thread — as this did — left the opening message in the
          // cache alone, so it vanished on reload and the owner never saw it.
          await persist.thread(created)
          for (const message of created.messages) {
            await persist.threadMessage(message, created.id, authorId(s))
          }
        },
      ),

    deleteThread: (id) =>
      commit(
        (s) => ({ threads: s.threads.filter((t) => t.id !== id) }),
        () => persist.deleteThread(id),
      ),

    /* ------------------------- families & children ------------------------ */
    addFamily: (family) => {
      const id = uid('fam')
      commit(
        (s) => ({ families: [...s.families, { ...family, id }] }),
        (s) => {
          const created = s.families.find((f) => f.id === id)
          return created ? persist.family(created) : Promise.resolve()
        },
      )
      return id
    },
    updateFamily: (id, patch) =>
      commit(
        (s) => ({ families: s.families.map((f) => (f.id === id ? { ...f, ...patch } : f)) }),
        (s) => {
          const family = s.families.find((f) => f.id === id)
          return family ? persist.family(family) : Promise.resolve()
        },
      ),

    addChild: (child) => {
      const id = uid('chd')
      commit(
        (s) => ({
          children: [...s.children, { hue: pickHue(s.children.length), ...child, id }],
        }),
        (s) => {
          const created = s.children.find((c) => c.id === id)
          return created ? persist.child(created) : Promise.resolve()
        },
      )
      return id
    },
    updateChild: (id, patch) =>
      commit(
        (s) => ({ children: s.children.map((c) => (c.id === id ? { ...c, ...patch } : c)) }),
        (s) => {
          const child = s.children.find((c) => c.id === id)
          return child ? persist.child(child) : Promise.resolve()
        },
      ),

    createParentLogin: async (familyId, name, email, password, preferredLanguage) => {
      const clean = email.trim()
      if (!clean) return null
      if (get().users.some((u) => u.email.toLowerCase() === clean.toLowerCase())) return null
      const credentials: PortalCredentials = { email: clean, password: password.trim() }

      // Rejects with the server's message; the caller surfaces it. The account
      // is created server-side with the service-role key and the credential
      // belongs to Supabase Auth — nothing password-shaped is kept in the store.
      await createParentLoginRequest({
        familyId,
        name,
        email: clean,
        password: credentials.password,
        preferredLanguage: preferredLanguage ?? 'en',
      })
      await applyHydration()
      return credentials
    },

    /* ------------------------------ enrollment ---------------------------- */
    submitEnrollment: (submission) => {
      const id = uid('enr')
      commit(
        (s) => ({
          enrollments: [
            { ...submission, id, submittedAt: todayISO(), status: 'pending' as const },
            ...s.enrollments,
          ],
        }),
        (s) => {
          const created = s.enrollments.find((e) => e.id === id)
          return created ? persist.enrollment(created) : Promise.resolve()
        },
      )
      return id
    },

    approveEnrollment: (id) => {
      const sub = get().enrollments.find((e) => e.id === id)
      if (!sub || sub.status !== 'pending') return null

      const familyId = uid('fam')
      const childIds = sub.children.map(() => uid('chd'))
      const cleanEmail = sub.email.trim()

      commit(
        (s) => {
        const family: Family = {
          id: familyId,
          name: sub.familyName,
          primaryContact: sub.primaryContact,
          relation: sub.relation,
          email: cleanEmail,
          phone: sub.phone,
          address: sub.address,
          secondary: sub.secondary,
          emergency: sub.emergency,
          joinedAt: todayISO(),
          notes: sub.notes,
        }
        const kids: Child[] = sub.children.map((c, i) => ({
          id: childIds[i] ?? uid('chd'),
          familyId,
          name: c.name,
          dob: c.dob,
          ageGroup: c.ageGroup,
          status: 'active' as const,
          plan: c.plan,
          // The form was filled in anonymously; a malformed schedule becomes
          // "not set" for the owner to fill in rather than a guess.
          schedule: sanitizeWeeklySchedule(c.schedule),
          startDate: c.startDate,
          teacher: 'Auntie Melissa',
          allergies: splitList(c.allergies),
          medications: splitList(c.medications),
          notes: c.notes,
          hue: pickHue(s.children.length + i),
        }))
        return {
          families: [...s.families, family],
          children: [...s.children, ...kids],
          enrollments: s.enrollments.map((e) =>
            e.id === id
              ? { ...e, status: 'approved' as const, reviewedAt: todayISO(), createdFamilyId: familyId }
              : e,
          ),
        }
      },
      async (s) => {
        const family = s.families.find((f) => f.id === familyId)
        if (family) await persist.family(family)
        for (const childId of childIds) {
          const child = s.children.find((c) => c.id === childId)
          if (child) await persist.child(child)
        }
        await persist.enrollmentStatus(id, 'approved', familyId)
      },
      )

      return { familyId, childIds }
    },

    declineEnrollment: (id) =>
      commit(
        (s) => ({
          enrollments: s.enrollments.map((e) =>
            e.id === id ? { ...e, status: 'declined' as const, reviewedAt: todayISO() } : e,
          ),
        }),
        () => persist.enrollmentStatus(id, 'declined'),
      ),

    /* -------------------------------- leads ------------------------------- */
    addLead: (lead) =>
      commit(
        (s) => ({
          leads: [
            { createdAt: todayISO(), status: 'New inquiry', tourDate: '', startDate: '', ...lead, id: uid('ld') },
            ...s.leads,
          ],
        }),
        (s) => {
          const created = s.leads[0]
          return created ? persist.lead(created) : Promise.resolve()
        },
      ),
    updateLead: (id, patch) =>
      commit(
        (s) => ({ leads: s.leads.map((l) => (l.id === id ? { ...l, ...patch } : l)) }),
        (s) => {
          const lead = s.leads.find((l) => l.id === id)
          return lead ? persist.lead(lead) : Promise.resolve()
        },
      ),

    /* ------------------------------ waitlist ------------------------------ */
    setWaitlist: (list) =>
      commit(
        () => ({ waitlist: list }),
        () => persist.waitlist(list),
      ),

    /* --------------------------- family calendar -------------------------- */
    addCalendarEvent: (event) => {
      const id = uid('cal')
      commit(
        (s) => ({
          calendarEvents: [...s.calendarEvents, { createdAt: todayISO(), ...event, id }],
        }),
        (s) => {
          const created = s.calendarEvents.find((e) => e.id === id)
          return created ? persist.calendarEvent(created, authorId(s)) : Promise.resolve()
        },
      )
      return id
    },
    updateCalendarEvent: (id, patch) =>
      commit(
        (s) => ({
          calendarEvents: s.calendarEvents.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        }),
        (s) => {
          const event = s.calendarEvents.find((e) => e.id === id)
          return event ? persist.calendarEvent(event, authorId(s)) : Promise.resolve()
        },
      ),
    deleteCalendarEvent: (id) =>
      commit(
        (s) => ({ calendarEvents: s.calendarEvents.filter((e) => e.id !== id) }),
        () => persist.deleteCalendarEvent(id),
      ),

    /* --------------------------- schedule changes -------------------------- */
    saveScheduleChange: ({ childId, date, blocks, note }) => {
      const stamp = nowISO()
      commit(
        (s) => {
          const existing = s.scheduleChanges.find((c) => c.childId === childId && c.date === date)
          const saved: ScheduleChange = existing
            ? { ...existing, blocks: sortedBlocks(blocks), note, updatedAt: stamp }
            : { id: uid('csc'), childId, date, blocks: sortedBlocks(blocks), note, createdAt: stamp, updatedAt: stamp }
          return { scheduleChanges: [...s.scheduleChanges.filter((c) => c !== existing), saved] }
        },
        (s) => {
          const saved = s.scheduleChanges.find((c) => c.childId === childId && c.date === date)
          return saved ? persist.scheduleChange(saved, authorId(s)) : Promise.resolve()
        },
      )
    },
    removeScheduleChange: (id) =>
      commit(
        (s) => ({ scheduleChanges: s.scheduleChanges.filter((c) => c.id !== id) }),
        () => persist.deleteScheduleChange(id),
      ),

    saveSchedulePlan: ({ childId, startsOn, schedule, note }) => {
      const stamp = nowISO()
      commit(
        (s) => {
          const existing = s.schedulePlans.find((p) => p.childId === childId && p.startsOn === startsOn)
          const saved: SchedulePlan = existing
            ? { ...existing, schedule, note, updatedAt: stamp }
            : { id: uid('csp'), childId, startsOn, schedule, note, createdAt: stamp, updatedAt: stamp }
          return { schedulePlans: [...s.schedulePlans.filter((p) => p !== existing), saved] }
        },
        (s) => {
          const saved = s.schedulePlans.find((p) => p.childId === childId && p.startsOn === startsOn)
          return saved ? persist.schedulePlan(saved, authorId(s)) : Promise.resolve()
        },
      )
    },
    removeSchedulePlan: (id) =>
      commit(
        (s) => ({ schedulePlans: s.schedulePlans.filter((p) => p.id !== id) }),
        () => persist.deleteSchedulePlan(id),
      ),

    /* ------------------------------ settings ------------------------------ */
    updateSettings: (patch) =>
      commit(
        (s) => ({ settings: { ...s.settings, ...patch } }),
        (s) => persist.settings(s.settings),
      ),
    updateRates: (patch) =>
      commit(
        (s) => ({ settings: { ...s.settings, rates: { ...s.settings.rates, ...patch } } }),
        (s) => persist.settings(s.settings),
      ),
    updatePolicies: (patch) =>
      commit(
        (s) => ({ settings: { ...s.settings, policies: { ...s.settings.policies, ...patch } } }),
        (s) => persist.settings(s.settings),
      ),
  }
})

/* ----------------------------- selector helpers ---------------------------- */

export const selectChildrenForFamily = (state: StoreState, familyId: string): Child[] =>
  state.children.filter((c) => c.familyId === familyId)

export const selectChild = (state: StoreState, id: string): Child | undefined =>
  state.children.find((c) => c.id === id)

export const selectFamily = (state: StoreState, id: string): Family | undefined =>
  state.families.find((f) => f.id === id)

export const selectInvoicesForFamily = (state: StoreState, familyId: string): Invoice[] =>
  state.invoices.filter((i) => i.familyId === familyId)

export const selectLogsForChild = (state: StoreState, childId: string): DailyLog[] =>
  state.dailyLogs.filter((l) => l.childId === childId)

export const selectAttendanceForChild = (state: StoreState, childId: string): AttendanceRecord[] =>
  state.attendance.filter((a) => a.childId === childId)
