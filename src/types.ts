import type { CorrectionKind } from './lib/attendanceEdit'

/**
 * Shared domain types for the Aunties Tykes app.
 *
 * Every record shape the app reads from Supabase or writes
 * through `src/store/useStore.ts` is declared here so the two stay honest
 * about each other.
 */

/* --------------------------------- auth ---------------------------------- */

export type Role = 'admin' | 'parent'

/**
 * Languages the parent portal can render in. Admin stays English-only by
 * design (see CLAUDE.md) — this only ever affects `src/pages/parent/**`.
 */
export const SUPPORTED_LANGUAGES = ['en', 'vi', 'es'] as const
export type Language = (typeof SUPPORTED_LANGUAGES)[number]

export interface User {
  id: string
  name: string
  email: string
  role: Role
  familyId?: string
  title?: string
  /**
   * UI language for the parent portal, set by the owner when the account is
   * created. Optional rather than defaulted: a profile row written before this
   * column existed won't have it, and every read site falls back to 'en'.
   */
  preferredLanguage?: Language
}

/** The subset of a profile the app keeps as the active session. */
export type SessionUser = Omit<User, 'password'>

/* -------------------------------- families -------------------------------- */

export interface Contact {
  name: string
  relation: string
  phone: string
}

export interface Family {
  id: string
  name: string
  primaryContact: string
  relation: string
  email: string
  phone: string
  address: string
  secondary: Contact
  emergency: Contact[]
  joinedAt: string
  notes: string
  /**
   * Weekly tuition rate agreed with this family, per enrolled child. Invoice
   * prefill bills every enrolled child at this rate for 4 weeks. Undefined
   * means no rate on file: prefill asks for one instead of guessing. The
   * Settings rate card is not a fallback; only its sibling discount is used.
   */
  customWeeklyRate?: number
}

/* -------------------------------- children -------------------------------- */

export type AgeGroup = 'Infant' | 'Toddler' | 'Preschool' | 'Elementary' | 'Middle School'
/**
 * 'summer_camp' is enrolled exactly like 'active' (see `isEnrolled` in
 * src/lib/schedule.ts); only the label differs. 'waitlist' and 'unenrolled'
 * are not enrolled. 'unenrolled' keeps the child and their history on file.
 */
export type ChildStatus = 'active' | 'summer_camp' | 'waitlist' | 'unenrolled'

/**
 * A day of the week. Weekend care is real (the owner also runs a camp). The
 * Monday-first display order is `WEEKDAYS` in src/lib/schedule.ts.
 */
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

/**
 * One stretch of care inside a day, 24h `HH:mm`. `end` is after `start`, so a
 * block never crosses midnight. Within a day blocks are sorted, do not overlap,
 * and number at most 3 — the database enforces the same rules (migration 0020).
 */
export interface ScheduleBlock {
  start: string
  end: string
}

/** The weekly pattern. A missing or empty day means not in that day. */
export type WeeklySchedule = Partial<Record<Weekday, ScheduleBlock[]>>

export interface Child {
  id: string
  familyId: string
  name: string
  /** ISO date, yyyy-MM-dd */
  dob: string
  ageGroup: AgeGroup
  status: ChildStatus
  /** Legacy free-text plan. Kept for children whose schedule was never set. */
  plan: string
  /**
   * The weekly pattern. Undefined = never set (stored as NULL): the schedule is
   * unknown, which is NOT the same as "not expected". `{}` = set, with no days.
   */
  schedule?: WeeklySchedule
  startDate: string
  teacher: string
  allergies: string[]
  medications: string[]
  notes: string
  /** Tailwind gradient stops used by the Avatar component. */
  hue: string
}

/**
 * A one-off change to one child's schedule on one date, overriding the weekly
 * pattern for that date only. Empty `blocks` = not coming that day.
 */
export interface ScheduleChange {
  id: string
  childId: string
  /** ISO date, yyyy-MM-dd */
  date: string
  blocks: ScheduleBlock[]
  note: string
  createdAt: string
  /** Restamped on every edit; drives the parent's "New" marker. */
  updatedAt: string
}

/**
 * A new weekly pattern that starts on a future date ("from the 20th, Mon/Wed/
 * Fri"). From `startsOn` the resolver uses it instead of `Child.schedule`; the
 * console then folds it into the child record (migration 0021).
 */
export interface SchedulePlan {
  id: string
  childId: string
  /** ISO date, yyyy-MM-dd: the first day the new pattern applies. */
  startsOn: string
  /** Never empty: at least one day has a time. */
  schedule: WeeklySchedule
  note: string
  createdAt: string
  /** Restamped on every edit; drives the parent's "New" marker. */
  updatedAt: string
}

export interface WaitlistProspect {
  id: string
  childName: string
  ageGroup: AgeGroup
  requested: string
  family: string
  note: string
}

/* ------------------------------- attendance ------------------------------- */

export type AttendanceStatus = 'present' | 'absent' | 'expected' | 'checked-out'

export interface AttendanceRecord {
  id: string
  childId: string
  /** ISO date, yyyy-MM-dd */
  date: string
  /** 24h HH:mm, or null when not yet recorded. */
  checkIn: string | null
  checkOut: string | null
  status: AttendanceStatus
  note: string
}

/**
 * One arrival and departure. A split day (7–9 am, then 3–6 pm) is two visits.
 * The day's AttendanceRecord stays the summary: first check-in, latest
 * check-out, status.
 */
export interface AttendanceVisit {
  id: string
  childId: string
  /** ISO date, yyyy-MM-dd */
  date: string
  /** 24h HH:mm */
  checkIn: string
  /** Null while the child is still here on this visit. */
  checkOut: string | null
}

/**
 * One change the owner made to a day's times, kept so the family can see it
 * (migration 0028). Times are 24h `HH:mm`.
 */
export interface AttendanceCorrection {
  id: string
  childId: string
  /** The day that was corrected, yyyy-MM-dd */
  date: string
  kind: CorrectionKind
  visitId: string | null
  beforeIn: string | null
  beforeOut: string | null
  afterIn: string | null
  afterOut: string | null
  beforeStatus: AttendanceStatus | null
  afterStatus: AttendanceStatus | null
  /** The owner's note, shown to parents word for word. May be empty. */
  reason: string
  /** ISO timestamp */
  correctedAt: string
}

/* --------------------------------- guests --------------------------------- */

/**
 * A drop-in child who is not enrolled: one stay on one day (migration 0032).
 * Linked to no family and no child. Families she shares it with receive this
 * whole row, so nothing private may ever be added here.
 */
export interface GuestDay {
  id: string
  name: string
  /** ISO date, yyyy-MM-dd */
  date: string
  /** 24h HH:mm */
  checkIn: string
  /** Null while the guest is still here. */
  checkOut: string | null
  note: string
  /** False = only the owner. */
  visibleToParents: boolean
  /** Which families, when shared. `null` = every family. Never an empty array. */
  audienceFamilyIds: string[] | null
  /** When a family last gained access; null if never shared. */
  sharedAt: string | null
  /** Up by one on every save; a stale save is refused. */
  version: number
}

/** A guest's daily log. Seen by the same families as the guest's day. */
export interface GuestLog {
  guestId: string
  meals: string
  naps: string
  potty: string
  mood: string
  activities: string[]
  notes: string
  attachments: LogAttachment[]
  author: string
  postedAt: string
}

/** The part of a guest's log the owner writes. */
export type GuestLogDraft = Omit<GuestLog, 'guestId' | 'author' | 'postedAt'>

/** The owner's own details about a guest. Never sent to a family. */
export interface GuestPrivate {
  guestId: string
  allergies: string
  emergencyName: string
  emergencyPhone: string
  privateNote: string
  incident: Incident | null
  /** Null = no price typed yet, which is not the same as 0. */
  amount: number | null
  /** ISO date, yyyy-MM-dd; null = not paid. */
  paidOn: string | null
  paidMethod: string
}

/** One change to a guest's day or times. The owner's private record. */
export interface GuestCorrection {
  id: string
  guestId: string
  beforeDate: string
  beforeIn: string
  beforeOut: string | null
  afterDate: string
  afterIn: string
  afterOut: string | null
  reason: string
  /** ISO timestamp */
  correctedAt: string
}

/* ------------------------------- daily logs ------------------------------- */

export interface LogPhoto {
  slot: number
  url: string
  caption: string
}

/**
 * A photo or PDF attached to a report's note home. The file lives in the
 * private `documents` bucket; parents reach it through a short-lived signed
 * URL, gated by the daily_log_attachment_read storage policy (migration 0016).
 */
export interface LogAttachment {
  storagePath: string
  fileName: string
  size: number
}

/**
 * An incident or injury recorded on a daily report. `recordedAt` is restamped
 * whenever the details change; a parent's acknowledgement is tied to it.
 */
export interface Incident {
  /** "HH:mm" */
  time: string
  location: string
  description: string
  /** The injury and the body part, or empty when nobody was hurt. */
  injury: string
  firstAid: string
  witnessedBy: string
  /** How and when the parent was told. */
  parentNotified: string
  /** ISO timestamp — the incident's version. */
  recordedAt: string
}

/** A parent confirming they read a document that asked for it. */
export interface DocumentAck {
  documentId: string
  profileId: string
  acknowledgedAt: string
}

/** A parent confirming they read one version of an incident report. */
export interface IncidentAck {
  logId: string
  profileId: string
  /** The `recordedAt` of the incident they read. */
  version: string
  acknowledgedAt: string
}

export interface DailyLog {
  id: string
  childId: string
  date: string
  meals: string
  naps: string
  potty: string
  mood: string
  activities: string[]
  notes: string
  photos: LogPhoto[]
  attachments: LogAttachment[]
  /** Null when there was no incident that day. */
  incident: Incident | null
  author: string
  /** When the report was first posted (created_at). Drives the "new" marker. */
  postedAt: string
}

/** Fields the daily-log composer supplies; the store fills in the rest. */
export type NewDailyLog = Omit<DailyLog, 'id' | 'author' | 'photos' | 'attachments' | 'incident' | 'postedAt'> &
  Partial<Pick<DailyLog, 'photos' | 'attachments' | 'incident' | 'author'>>

/* -------------------------------- invoices -------------------------------- */

export type InvoiceStatus = 'paid' | 'unpaid' | 'overdue'

export interface LineItem {
  label: string
  qty: number
  unit: number
  amount: number
}

export interface Payment {
  id: string
  date: string
  amount: number
  method: string
  ref: string
}

export interface Invoice {
  id: string
  familyId: string
  period: string
  issuedAt: string
  dueDate: string
  amount: number
  lineItems: LineItem[]
  payments: Payment[]
  memo: string
}

/** Fields the invoice composer supplies; the store assigns id/issuedAt/payments. */
export type NewInvoice = Omit<Invoice, 'id' | 'issuedAt' | 'payments'> &
  Partial<Pick<Invoice, 'issuedAt'>>

export type NewPayment = Omit<Payment, 'id' | 'date'> & Partial<Pick<Payment, 'date'>>

/* -------------------------------- documents ------------------------------- */

export type DocumentCategory = 'Handbooks' | 'Policies' | 'Forms' | 'Menus' | 'Calendars'

export interface DocumentRecord {
  id: string
  title: string
  category: DocumentCategory
  size?: number
  fileName?: string
  /** Object key in the private `documents` bucket. Absent = no file behind it. */
  storagePath?: string
  visibleToParents: boolean
  uploadedBy: string
  uploadedAt: string
  url: string
  requiresAck: boolean
  /**
   * "Keep visible" on the admin Documents page: shown on every week instead of
   * only the week it was added. Admin view only — parents' access is unchanged.
   */
  pinned: boolean
  /**
   * Which families can see a document that is shared with parents. `null` =
   * every family. Never an empty array. See src/lib/documentAudience.ts.
   */
  audienceFamilyIds: string[] | null
  /** When an edit last gave a family new access; the "New" cue uses it. */
  audienceChangedAt: string | null
}

/** Metadata handed back by FileUploader once a file is stored. */
export interface UploadedFileMeta {
  title: string
  fileName: string
  size: number
  /** Where the file actually landed. */
  storagePath: string
}

/** Fields a caller supplies to the store; the rest are defaulted. */
export type NewDocument = Partial<DocumentRecord> & Pick<DocumentRecord, 'title'>

/* ----------------------------- communications ----------------------------- */

/** Either the literal 'all' or a family id. */
export type Audience = string

export interface Announcement {
  id: string
  title: string
  audience: Audience
  date: string
  body: string
  /** Optional file attached at posting time. */
  attachmentFileName?: string
  attachmentSize?: number
  /** Object key in the private `documents` bucket. Absent = no file behind it. */
  attachmentStoragePath?: string
}

export type NewAnnouncement = Omit<Announcement, 'id' | 'date'> & Partial<Pick<Announcement, 'date'>>

export interface ThreadMessage {
  id: string
  from: Role
  authorName: string
  at: string
  body: string
}

export type NewThreadMessage = Omit<ThreadMessage, 'id' | 'at'> & Partial<Pick<ThreadMessage, 'at'>>

export interface Thread {
  id: string
  familyId: string
  subject: string
  updatedAt: string
  messages: ThreadMessage[]
}

export type NewThread = Omit<Thread, 'id' | 'updatedAt' | 'messages'> &
  Partial<Pick<Thread, 'updatedAt' | 'messages'>>

/* ------------------------------ enrollment -------------------------------- */

/** A family record before it exists — everything except the assigned id. */
export type NewFamily = Omit<Family, 'id'>

/** A child record before it exists. `hue` is assigned automatically if omitted. */
export type NewChild = Omit<Child, 'id' | 'hue'> & Partial<Pick<Child, 'hue'>>

export type EnrollmentStatus = 'pending' | 'approved' | 'declined'

/** One child as typed into the public enrollment form, before conversion. */
export interface EnrollmentChildDraft {
  id: string
  name: string
  dob: string
  ageGroup: AgeGroup
  /** Legacy dropdown value. Forms submitted before schedules existed carry it; new ones send ''. */
  plan: string
  /**
   * The weekly grid as the parent filled it in. Absent on older submissions and
   * when left empty. Untrusted (an anonymous form wrote it): approval runs it
   * through `sanitizeWeeklySchedule`.
   */
  schedule?: WeeklySchedule
  startDate: string
  /** Free text as the parent typed it; split into a list on approval. */
  allergies: string
  medications: string
  notes: string
}

/**
 * A completed public enrollment form awaiting the owner's review. Approving one
 * creates the family, its children, and a parent portal login in a single step.
 */
export interface EnrollmentSubmission {
  id: string
  submittedAt: string
  status: EnrollmentStatus
  familyName: string
  primaryContact: string
  relation: string
  email: string
  phone: string
  address: string
  secondary: Contact
  emergency: Contact[]
  children: EnrollmentChildDraft[]
  notes: string
  acknowledgedHandbook: boolean
  /** Set once reviewed. */
  reviewedAt?: string
  createdFamilyId?: string
}

export type NewEnrollmentSubmission = Omit<EnrollmentSubmission, 'id' | 'submittedAt' | 'status'>

/** What the owner hands to a family after approving their enrollment. */
export interface PortalCredentials {
  email: string
  password: string
}

/**
 * Approving an enrollment creates the family and its children only. Portal
 * accounts are made separately, one per guardian, so the owner always chooses
 * the password and can repeat it to anyone who forgets it.
 */
export interface ApprovalResult {
  familyId: string
  childIds: string[]
}

/* ----------------------------- family calendar ---------------------------- */

export type CalendarEventKind =
  /** Closed all day — a holiday or a vacation day. */
  | 'closure'
  /** Open, but care ends early. */
  | 'early_close'
  /** Picture day, pajama day, a theme day. */
  | 'activity'
  /** A dated note: "bring a change of clothes". */
  | 'reminder'
  /** One child only: "Johnny is not coming Tuesday". */
  | 'schedule_exception'

/**
 * An event the owner authored. Birthdays and invoice due dates are NOT stored
 * here — they are derived from `Child.dob` and `Invoice.dueDate` when the
 * calendar is assembled, so they never need re-entering or fall out of sync.
 */
export interface CalendarEvent {
  id: string
  kind: CalendarEventKind
  title: string
  note: string
  /** ISO date, yyyy-MM-dd */
  startsOn: string
  /** Undefined for a single day; set for a vacation week and the like. */
  endsOn?: string
  /** 24h HH:mm. Only meaningful on `early_close`. */
  closesAt?: string
  /** Only set on `schedule_exception`; undefined means daycare-wide. */
  childId?: string
  visibleToParents: boolean
  createdAt: string
}

export type NewCalendarEvent = Omit<CalendarEvent, 'id' | 'createdAt'> &
  Partial<Pick<CalendarEvent, 'createdAt'>>

/* --------------------------------- leads ---------------------------------- */

export interface Lead {
  id: string
  parentName: string
  email: string
  phone: string
  childAges: string
  message: string
  createdAt: string
  /** A tour the owner arranged. Never written by the public form. */
  tourDate: string
  /** When the family would like to start, as they gave it. '' when not given. */
  startDate: string
  /** The days and times of care they asked for. Absent when they did not say. */
  schedule?: WeeklySchedule
  status: string
}

export type NewLead = Omit<Lead, 'id' | 'createdAt' | 'status' | 'tourDate' | 'startDate'> &
  Partial<Pick<Lead, 'createdAt' | 'status' | 'tourDate' | 'startDate'>>

/* -------------------------------- settings -------------------------------- */

export interface Rates {
  fullTime: number
  partTime: number
  dropIn: number
  registrationFee: number
  lateFeePerMinute: number
  siblingDiscountPct: number
}

export interface Policies {
  sick: string
  latePickup: string
  holidays: string
  potty: string
}

export interface Settings {
  businessName: string
  tagline: string
  director: string
  address: string
  phone: string
  email: string
  hours: string
  capacity: number
  ratios: string
  rates: Rates
  policies: Policies
}

/* ---------------------------- marketing content --------------------------- */

export interface Program {
  id: string
  name: string
  ages: string
  hours: string
  ratio: string
  spots: string
  slot: number
  image: string
  summary: string
  routine: string[]
  highlights: string[]
}

export interface TeamMember {
  id: string
  name: string
  role: string
  slot: number
  image: string
  bio: string
  creds: string[]
}

export type GalleryCategory = 'Classroom' | 'Outdoor' | 'Activities'

export interface GalleryItem {
  id: string
  slot: number
  category: GalleryCategory
  title: string
  src: string
}

export interface Testimonial {
  id: string
  quote: string
  name: string
  detail: string
}

export interface Faq {
  q: string
  a: string
}

export interface RevenuePoint {
  month: string
  collected: number
  billed: number
}

/* --------------------------------- toasts --------------------------------- */

export type ToastTone = 'success' | 'error' | 'info'

export interface Toast {
  id: string
  tone: ToastTone
  title: string
  description?: string
}

export type NewToast = Omit<Toast, 'id' | 'tone'> & Partial<Pick<Toast, 'tone'>>
