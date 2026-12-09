/**
 * What the scene shows, from the app's own state (Tykes World T1.7). Pure
 * mappers; the thin hooks that feed them come in T4.2 and T5.2.
 *
 * The parent side takes only what `useFamilyScope` (the RLS mirror) gives it,
 * so a family's cubby can never show another family's children.
 */
import type { Child } from '../types.ts'

/**
 * The unread counts the world reads. A full `UnreadCounts` from
 * src/lib/unread.ts satisfies it; it is spelled out here because importing
 * unread.ts, even for its type, pulls the store and Supabase into the Node
 * test build.
 */
export interface WorldUnread {
  documents: number
  messages: number
  enrollments: number
  dailyReports: number
  inquiries: number
  calendar: number
  roGuide: number
}

/** Ro at her desk: what she is doing right now. */
export type RoPresence = 'idle' | 'listening' | 'thinking' | 'speaking'

export interface AdminWorldState {
  messages: number
  documents: number
  inquiries: number
  enrollmentsWaiting: number
  roGuideNew: boolean
  hereNow: number
  dueNow: number
  proposalsPending: number
  ro: RoPresence
}

export interface ParentWorldState {
  messages: number
  documents: number
  dailyReports: number
  calendar: number
  invoiceOpen: boolean
  overdue: boolean
  kids: ReadonlyArray<{ id: string; name: string; here: boolean }>
}

export function adminWorldStateFrom(input: {
  unread: WorldUnread
  hereNow: number
  dueNow: number
  proposalsPending: number
  ro: RoPresence
}): AdminWorldState {
  return {
    messages: input.unread.messages,
    documents: input.unread.documents,
    inquiries: input.unread.inquiries,
    enrollmentsWaiting: input.unread.enrollments,
    roGuideNew: input.unread.roGuide > 0,
    hereNow: input.hereNow,
    dueNow: input.dueNow,
    proposalsPending: input.proposalsPending,
    ro: input.ro,
  }
}

/** The slice of `useFamilyScope` the cubby needs; a full FamilyScope satisfies it. */
export interface CubbyScope {
  activeKids: ReadonlyArray<Pick<Child, 'id' | 'name'>>
  outstanding: number
  overdueCount: number
}

export function parentWorldStateFrom(input: {
  unread: WorldUnread
  scope: CubbyScope
  hereIds: ReadonlySet<string>
}): ParentWorldState {
  return {
    messages: input.unread.messages,
    documents: input.unread.documents,
    dailyReports: input.unread.dailyReports,
    calendar: input.unread.calendar,
    invoiceOpen: input.scope.outstanding > 0,
    overdue: input.scope.overdueCount > 0,
    kids: input.scope.activeKids.map((child) => ({ id: child.id, name: child.name, here: input.hereIds.has(child.id) })),
  }
}
