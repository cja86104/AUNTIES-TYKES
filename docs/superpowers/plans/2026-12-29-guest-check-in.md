# Guest (Drop-in) Check-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner record a guest child's day (times, log, price) and choose which families see it, with Ro able to do the same.

**Architecture:** Guests live in four new tables and never touch children, attendance, daily_logs or invoices. All writes go through two database functions, shared by the console and Ro. Row security decides what a family's browser receives.

**Tech Stack:** Vite + React 18 + TS strict, Supabase Postgres/RLS, zustand write-through store, Node test runner, Ro tools in `api/_lib/ai/`.

**Spec:** `docs/superpowers/specs/2026-12-29-guest-check-in-design.md`

## Global Constraints

- The app is live. New files where possible; edits to existing files are additions only.
- Migration 0032 runs in Supabase **before** the app code is pushed.
- No suppressions. `npm run lint`, `npm run typecheck`, `npm test` exit 0 with zero warnings after every task.
- Chris commits and pushes. No branches, no commits. Stop for his review after every task.
- A guest is never linked to a family, child, schedule or invoice.
- Private fields (allergies, emergency contact, private note, incident, price, paid, corrections) stay in `guest_private` / `guest_corrections`, never in `guest_days` / `guest_logs`.
- Families are never told a time was changed. Logs show only filled-in sections. No price shows as "No price yet", never $0.
- Eastern time only (`todayISO`, `nowTime`; `todayInZone` on the server).
- en / es / vi at exact key parity. Mobile Safari first.

## Review Focus

1. A guest left checked in overnight: the past day shows "No check-out, add one", as children do. (Task 2)
2. Two guests with the same name on one day, or one guest back later: two entries, each editable alone. (Task 2)
3. Two tabs or Ro saving the same guest: the second is refused, re-reads and says so. (Task 2)
4. An audience family is deleted later: the entry must be re-saved with someone chosen or Only me, never silently every family. (Task 2)
5. An incident on a shared guest: nothing about it, including that it exists, appears on the family side. (Tasks 3, 4)

---

### Task 1: Database and privacy rules — DONE 2026-12-29

**Files:** `supabase/migrations/0032_guests.sql`, `tests/guestsMigration.test.ts`

**Interfaces — produces:**
- `save_guest(p_id text, p_expected_version int|null, p_guest jsonb, p_private jsonb|null, p_reason text) returns int` (new version); raises `guest_changed` when stale.
- `save_guest_log(p_guest_id text, p_log jsonb|null, p_incident jsonb|null) returns void`.
- `section_views.section` accepts `'guests'`.

- [x] Migration and text guard written; `npm test` passes.
- [x] Run in a throwaway Postgres after 0001–0031, twice, with 36 behavior checks as owner, two families and signed-out.
- [x] Chris ran 0032 in the Supabase SQL editor (before Task 2's code is pushed).

### Task 2: Attendance — DONE 2026-12-29 (awaiting Chris's review)

**Files:**
- Create: `src/lib/guests.ts` (pure, import-free), `src/components/GuestEditor.tsx`, `src/components/GuestAttendanceCard.tsx`
- Modify: `src/types.ts`, `src/lib/database.types.ts`, `src/lib/db.ts`, `src/lib/persist.ts`, `src/store/useStore.ts`, `src/pages/admin/AdminAttendance.tsx`, `src/pages/admin/AdminDashboard.tsx`, `src/pages/admin/AdminBilling.tsx`
- Test: `tests/guests.test.ts`

**Interfaces — produces:**
- Types `GuestDay { id, name, date, checkIn, checkOut: string|null, note, visibleToParents, audienceFamilyIds: string[]|null, sharedAt: string|null, version }`, `GuestPrivate { guestId, allergies, emergencyName, emergencyPhone, privateNote, incident: Incident|null, amount: number|null, paidOn: string|null, paidMethod }`, `GuestLog`, `GuestCorrection`.
- `guestsOn(guests, date): GuestDay[]` sorted by check-in, then id.
- `guestProblem(draft, ctx: { today, nowHHmm }): 'no-name'|'future-date'|'bad-time'|'out-not-after-in'|'future-time'|'open-on-past-day'|'no-families'|null`.
- `guestMoney(guests, privates): { charged, paid, owed, unpriced }` (`unpriced` is a count).
- Store: `guestDays`, `guestLogs`, `guestPrivate`, `guestCorrections`; `saveGuest(input): Promise<boolean>`, `checkOutGuest(id): Promise<boolean>`, `deleteGuest(id): Promise<boolean>`. These wait for the database before changing the screen, unlike `commit`, because `version` must be the real one. On `guest_changed`, re-hydrate and toast "This guest changed while you were editing. Reopen it to see the latest."

- [x] **Step 1: Failing tests** in `tests/guests.test.ts`: one per problem code; a valid open guest today returns null; `guestsOn` keeps two same-name entries; `guestMoney` over $55 paid, $40 unpaid and one null gives `{ charged: 95, paid: 55, owed: 40, unpriced: 1 }`; $0 counts as priced.
- [x] **Step 2:** `npm test` → FAIL (module missing).
- [x] **Step 3:** Write `src/lib/guests.ts`, then types, mappers, `persist` and store actions.
- [x] **Step 4:** `GuestEditor` (one modal for add and edit): name with a `datalist` of past names, date (max today), in, out / "Still here", note ("Families you share with see this"), `Only me` plus `FamilyAudiencePicker`, price, paid + method, and a "Private, only you" group; private reason and "Corrected before" when editing.
- [x] **Step 5:** `GuestAttendanceCard` under the main list: count badge, times, "Seen by", price state, Out / Edit / Delete with confirm. Add-guest button in the page header. "Present now" keeps counting children; guests here are named in its sub-line. CSV adds guest rows at the end with `Guest` in Scheduled; the existing columns do not change.
- [x] **Step 6:** Dashboard line for guests still here, unpaid or unpriced; Billing "Drop-in guests" card. Family invoice totals are not touched.
- [x] **Step 7:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Stop for review.

**Built differently from the plan:**
- Sharing is checked by the existing `normalizeAudience`, so `guestProblem` has no `no-families` code; prices are read by `parsePrice`.
- `readGuests` in `persist.ts` fails softly: if guests cannot be read, the rest of the app still loads and the owner gets a toast.
- Billing and the dashboard open the same `GuestEditor`; they are `GuestBillingCard` and `GuestAlerts`.

### Task 3: Daily logs — DONE 2026-12-29 (awaiting Chris's review)

**Files:**
- Create: `src/components/GuestLogEditor.tsx`, `src/components/GuestLogCard.tsx`
- Modify: `src/pages/admin/AdminDailyLogs.tsx`, `src/store/useStore.ts`, `src/lib/persist.ts`
- Test: `tests/guests.test.ts`

**Interfaces:** consumes Task 2 types; produces `saveGuestLog(guestId, log: GuestLogDraft|null, incident: Incident|null): Promise<boolean>` and pure `guestLogPayload(draft): GuestLogDraft|null` (null when every shared section is empty).

- [x] **Step 1: Failing tests:** an incident with no other section gives a null log; blank sections are dropped; one photo alone is a log.
- [x] **Step 2:** Implement. The existing composer and `DailyLogCard` are not modified; guest logs get a "Guests" tab and a New guest log button that picks from guests on file. Uploads reuse `FileUploader` with the staged/removed cleanup from `AdminDailyLogs`.
- [x] **Step 3:** The form says next to photos who will see them, and on the incident "Only you see this". Deleting a guest or log also removes its stored files.
- [x] **Step 4:** All checks. Stop for review.

**Built differently from the plan:**
- `DailyLogCard` gained one optional `name` prop, and `GuestLogCard` wraps it, so a guest's log looks exactly like a child's without copying the card. Task 4 passes no `incident`.
- Guests with no log are listed with a Write log button on Daily logs and on Attendance, instead of a picker.
- The mood list moved to `src/data/moods.ts` so both forms share it.
- Fixed on the way: two or more photos on any report made the page scroll sideways on a phone (`min-w-0` on the card).

### Task 4: Family side — DONE 2026-12-29 (awaiting Chris's review)

**Files:** Create `src/components/ParentGuestCard.tsx`; modify `src/pages/parent/ParentAttendance.tsx`, `src/pages/parent/ParentDashboard.tsx`, `src/lib/unread.ts`, `src/i18n/locales/{en,es,vi}.json`; tests `tests/guests.test.ts`, `tests/guestPrivacy.test.ts`

**Interfaces:** `newGuests(guests, logs, seenAt)` in `src/lib/unread.ts`: new when `sharedAt` or the log's post time is after `seenAt`. `UnreadCounts.attendance` returns it for parents and stays 0 for the owner.

- [x] **Step 1: Failing tests:** `newGuests` cases (never opened, shared since, log posted since, neither); source guard that no file in `src/pages/parent` or `ParentGuestCard.tsx` mentions `guestPrivate`, `guestCorrections`, `incident` for a guest, or a price.
- [x] **Step 2:** Implement: name, date, times, note, log, New pill. The section is absent when nothing is shared.
- [x] **Step 3:** All checks, including `tests/i18nParity.test.ts` and `tests/privateCorrections.test.ts`. Stop for review.

**Built differently from the plan:**
- The component is `ParentGuests.tsx` (notice, list and dashboard hook). `newGuests` and `guestsForFamily` live in `src/lib/guests.ts`, where they can be tested; `useFamilyScope` exposes `guests`.
- A log is folded away until the parent taps Read the log, so photos download only when wanted.

### Task 5: Ro, guide and docs — DONE 2026-12-29

**Files:** Create `api/_lib/ai/tools/guests.ts`; modify `api/_lib/ai/tools/index.ts`, `api/_lib/ai/execute.ts`, `api/_lib/ai/projection.ts`, `src/data/roGuide.ts`, `CLAUDE.md`, `.claude/ARCHITECTURE.md`, `AI-ADMIN-ASSISTANT-PLAN.md`

**Interfaces:** `guest_list` (read, by date), `guest_save` (add, check out, correct, price, paid, audience), `guest_log_write`, `guest_delete`. Every write only proposes; the write lives in `execute.ts` behind her tap and calls the Task 1 functions. A new guest is Only me unless she names who sees it, and the card always states who will.

- [x] **Step 1:** Implement with the readers in `kit.ts`, reusing `guestProblem` so Ro and the console refuse the same things. No existing tool changes.
- [x] **Step 2:** Ro Guide topic with examples ("Add a guest, Mia, 9:05 to 3:30, $55"); move `RO_GUIDE_UPDATED_AT` to the time of the change.
- [x] **Step 3:** CLAUDE.md: guests section (tables, the private-field rule, the two functions, billing separation).
- [x] **Step 4:** All checks, then a full review of the feature. Fix every finding. Stop for Chris's test run and push.

**Built differently from the plan:**
- The three executors are in `api/_lib/ai/guestExecutors.ts`, registered in `execute.ts`.
- `attendance_today`'s description now points at `guest_list`, and Ro's opening numbers mention guests here now and past guests still missing something.

**Final review (2026-12-29).** The author's own pass found that a stale log form
could erase an incident. An independent reviewer then raised 21 findings (7
important, 14 minor), all fixed:

- Saving: a lost answer, a retry, a stale form or closing mid-save can no longer
  widen sharing, lose photos or overwrite someone else (`src/lib/guestSave.ts`).
- Ro: null and unknown arguments never become changes, every family is named,
  things can be emptied, and a late card is refused if what it showed changed.
- Database: `0033_guest_hardening.sql` (expected-state check under a lock, no
  implied "every family", refresh of open consoles without a signal to families,
  a deleted guest forgotten in Ro's log).
- Screens: strict comma prices, a warning when a paid price changes, a reason
  when Out cannot work, guests in the week list and search count, forms that
  outlive their list.
- Tests: `tests/guestSave.test.ts`, `tests/roGuests.test.ts`, and an exact list
  of the columns a family can be sent.
- [ ] Chris runs 0033 in the Supabase SQL editor **before** pushing the app code.
