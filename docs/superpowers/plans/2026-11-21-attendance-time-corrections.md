# Attendance Time Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can correct check-in and check-out times on any date (edit, add, remove a visit; absent vs no record), and every correction is shown to that child's parents.

**Architecture:** Pure validation, day-summary and diff functions (tested in Node) feed one atomic database function, `correct_attendance_day`, which writes the visits, the day summary and the correction rows in one transaction. The console and Ro both call it. Parents read a new `attendance_corrections` table limited to their own children by RLS.

**Tech Stack:** Supabase Postgres + RLS + a `plpgsql` function, Vite/React/TS strict, zustand write-through store, react-i18next (en/es/vi), Node test runner (pure modules only).

**Spec:** `docs/superpowers/specs/2026-11-21-attendance-time-corrections-design.md`

## Global Constraints

- `attendance_visits` is the truth of every arrival and departure; `attendance` stays the day summary (first check-in, latest check-out, status). After any correction they agree, by construction and by a server check.
- Eastern time only: client `todayISO()` / `nowTime()` from `src/lib/helpers.ts` (`DAYCARE_TIME_ZONE`); server `ctx.today` and `stampTime()` in `api/_lib/ai/tools/records.ts`. Times are wall-clock `HH:mm`; no time-zone arithmetic.
- Existing database rules stay: `check_out >= check_in`; at most one open visit per child per day (a partial unique index, **not deferrable**).
- Parents see only their own children's corrections (RLS mirrors `own_attendance_visits`, plus a client filter).
- The quick Absent button and Ro's `attendance_set` keep refusing absent once times exist; only the new editor may remove times, and it logs every removal.
- Additive migration, idempotent, applied **before** the app code ships. Lowest unused migration number at build time (`ls supabase/migrations`; latest today is `0026`, two files share `0025`, do not copy that). Written below as `<N>`.
- Owner rules: new things notify (nav badge + "New" pill); Ro keeps up (`api/_lib/ai/tools/`); update `src/data/roGuide.ts` and move `RO_GUIDE_UPDATED_AT` to the time of the change (never future); reports show only what was filled in.
- i18n: en/es/vi keep exact key parity. Spanish and Vietnamese strings are plain machine-quality drafts, flagged in the report for a native read.
- No `any`, no `eslint-disable`, no `@ts-ignore`, no new dependency. `npm run lint`, `npm run typecheck`, `npm test` exit 0 after every task; `npm run build` may print only the two known zod Rollup warnings.
- Chris makes every commit and never wants a branch created. Each task ends with **report-and-stop**, not `git commit`.

## Review Focus

1. The original bug: a child from a past day with a visit still open. Setting the out time closes it, the day becomes `checked-out`, the parent's hours stat updates, and the parent sees "pickup time added".
2. Out not after in, overlapping visits, two open visits, a time later than now on today, and any future date are each refused with a plain message by the editor **and** by the database function; nothing is saved.
3. Removing the last visit forces a choice between "Absent" and "No record"; the day never ends as a ghost "present" with no times.
4. A parent of another family never receives a correction for someone else's child (client filter and RLS).
5. The editor was opened, then the child was checked out on the tablet: the stale save is refused ("this day changed — reopen it"), and the editor reloads the day instead of overwriting.

## File Structure

- Create `supabase/migrations/<N>_attendance_corrections.sql` — table, RLS, realtime, `section_views` value, `valid_visit_set`, `correct_attendance_day`.
- Create `src/lib/attendanceEdit.ts` — pure validation, summary, diff. Import-free except type imports.
- Create `tests/attendanceEdit.test.ts`, `tests/attendanceCorrectionsMigration.test.ts`, `tests/correctionNotices.test.ts`, and `tests/i18nParity.test.ts` (or extend it if it already exists by then).
- Create `src/components/AttendanceDayEditor.tsx` — the editor dialog.
- Modify `src/types.ts`, `src/lib/database.types.ts`, `src/lib/db.ts`, `src/lib/persist.ts`, `src/lib/visits.ts` (export `hhmm`), `src/store/useStore.ts`.
- Modify `src/lib/unread.ts`, `src/layouts/ParentLayout.tsx`, `src/pages/parent/ParentAttendance.tsx`, `src/pages/parent/ParentChildDetail.tsx`, `src/i18n/locales/{en,es,vi}.json`.
- Modify `src/pages/admin/AdminAttendance.tsx`, `src/pages/admin/AdminChildDetail.tsx`.
- Modify `api/_lib/ai/tools/records.ts`, `api/_lib/ai/execute.ts`, `src/data/roGuide.ts`.
- Modify `CLAUDE.md` (Schedules & attendance) and `.claude/ARCHITECTURE.md`.

---

### Task 1: The pure editing rules

**Files:**
- Create: `src/lib/attendanceEdit.ts`
- Modify: `src/lib/visits.ts` (export the existing `hhmm` helper, nothing else)
- Test: `tests/attendanceEdit.test.ts`

**Interfaces:**
- Consumes: `AttendanceStatus` type from `src/types`; `hhmm(value: string): string` from `src/lib/visits` (cuts `HH:mm:ss` to `HH:mm`).
- Produces:
  - `interface VisitDraft { id: string; checkIn: string; checkOut: string | null }` (`HH:mm`, null = still here)
  - `interface EditContext { date: string; today: string; nowHHmm: string }`
  - `type ProblemCode = 'bad-time' | 'out-not-after-in' | 'overlap' | 'two-open' | 'open-not-last' | 'future-time' | 'future-date' | 'open-on-past-day'`
  - `interface Problem { code: ProblemCode; visitId: string | null }`
  - `validateVisits(after: readonly VisitDraft[], before: readonly VisitDraft[], ctx: EditContext): Problem[]` — empty means valid. Visits unchanged from `before` (same id, same times) are exempt from `out-not-after-in`, `future-time` and `open-on-past-day`, so an old equal-minute visit never blocks fixing a different one. A date after `ctx.today` returns `[{ code: 'future-date', visitId: null }]` and nothing else.
  - `interface DaySummary { checkIn: string | null; checkOut: string | null; status: AttendanceStatus }`
  - `summarizeDay(visits: readonly VisitDraft[], whenNone: 'absent' | 'expected'): DaySummary` — no visits → `{ null, null, whenNone }`; any open visit → `checkOut: null`, status `'present'`; all closed → `checkOut` = latest out, status `'checked-out'`; `checkIn` = earliest in.
  - `type CorrectionKind = 'time_changed' | 'visit_added' | 'visit_removed' | 'status_changed'`
  - `interface CorrectionDraft { kind: CorrectionKind; visitId: string | null; beforeIn: string | null; beforeOut: string | null; afterIn: string | null; afterOut: string | null; beforeStatus: AttendanceStatus | null; afterStatus: AttendanceStatus | null }`
  - `diffDay(before: { visits: readonly VisitDraft[]; status: AttendanceStatus | null }, after: { visits: readonly VisitDraft[]; status: AttendanceStatus }): CorrectionDraft[]` — matched by visit id: changed times → `time_changed`; id only in `after` → `visit_added`; id only in `before` → `visit_removed`; a status change with **no visit changes** (absent ↔ expected, or none → absent) → one `status_changed`. Status changes that merely follow from visit changes (present → checked-out) produce no `status_changed`. Unchanged input → `[]`.

- [ ] **Step 1: Write the failing tests** in `tests/attendanceEdit.test.ts` (style of `tests/visits.test.ts`). A helper `v(id, in, out)` builds drafts; context `{ date: '2026-11-20', today: '2026-11-21', nowHHmm: '14:30' }` unless stated.
  - valid: one closed visit `09:00–15:00` → `[]`; split day `07:00–09:00`, `15:00–18:00` → `[]`.
  - `'bad-time'` for `'9:00'`, `'24:00'`, `'12:60'`, `''` (assert `code` and `visitId`).
  - `'out-not-after-in'` for `10:00–10:00` and `10:00–09:00` when touched; the same equal-minute visit left **unchanged** while another visit is edited → `[]`.
  - `'overlap'` for `07:00–10:00` + `09:30–12:00`; touching ends `07:00–09:00` + `09:00–12:00` → `[]`.
  - `'two-open'` for two visits with `checkOut: null`; `'open-not-last'` for an open `07:00` visit followed by a later closed visit.
  - `'open-on-past-day'` when a touched visit is open and `date < today`; an untouched open visit on a past day → `[]` (the bug state can be viewed and then fixed).
  - `'future-time'` on today (`date === today`, now `14:30`): out `14:31` → problem, out `14:30` → `[]`; on a past date `23:59` → `[]`.
  - `'future-date'`: `date: '2026-11-22'` → exactly `[{ code: 'future-date', visitId: null }]`.
  - `summarizeDay`: split day → in `07:00`, out `18:00`, `'checked-out'`; one open visit → out `null`, `'present'`; `[]` with `'absent'` → `{ null, null, 'absent' }`; with `'expected'` → status `'expected'`.
  - `diffDay`: unchanged → `[]`; out `null → '17:42'` → one `time_changed` with before/after out; added visit → one `visit_added` (before fields null); removed → one `visit_removed`; two edits → two entries; `absent → expected` with no visits → one `status_changed` (`beforeStatus 'absent'`, `afterStatus 'expected'`); `present → checked-out` caused by closing a visit → exactly one `time_changed` and **no** `status_changed`.
- [ ] **Step 2: Run** `npm test` — expect FAIL (module not found).
- [ ] **Step 3: Implement** to the signatures above. Normalise every incoming time with `hhmm` before comparing; compare as `HH:mm` strings after the format check `^([01]\d|2[0-3]):[0-5]\d$`.
- [ ] **Step 4: Run** `npm test && npm run lint && npm run typecheck` — expect exit 0.
- [ ] **Step 5: Report and stop.**

---

### Task 2: Migration — corrections table, function, parent read

**Files:**
- Create: `supabase/migrations/<N>_attendance_corrections.sql`
- Test: `tests/attendanceCorrectionsMigration.test.ts`

**Interfaces:**
- Produces: table `public.attendance_corrections`; function `public.valid_visit_set(p_visits jsonb) returns boolean`; function `public.correct_attendance_day(p_child_id text, p_date date, p_expected jsonb, p_visits jsonb, p_status public.attendance_status, p_note text, p_reason text, p_corrections jsonb) returns void`; `section_views` allows `'attendance_corrections'`. JSON shapes: visits `[{ "id": text, "checkIn": "HH:mm", "checkOut": "HH:mm" | null }]`; corrections `[{ "id": text, "kind": text, "visitId": text | null, "beforeIn", "beforeOut", "afterIn", "afterOut", "beforeStatus", "afterStatus": text | null }]`.

- [ ] **Step 1: Write the failing drift test** (SQL cannot run in Node): read the newest `*_attendance_corrections.sql`; assert it contains `create table if not exists public.attendance_corrections`, `enable row level security`, `create policy admin_all`, `own_attendance_corrections`, `valid_visit_set`, `correct_attendance_day`, `public.is_admin()`, `attendance_day_changed`, `pg_advisory_xact_lock`, `'attendance_corrections'` inside a `section_views_section_check` definition that **also** still lists `'documents', 'messages', 'daily_reports', 'inquiries', 'schedule_changes', 'ro_guide'`, and `alter publication supabase_realtime add table`.
- [ ] **Step 2: Run** `npm test` — expect FAIL.
- [ ] **Step 3: Write the migration**, header comment in the style of 0020 (what, why, "APPLY THIS BEFORE deploying the app code").
  - Table columns: `id text primary key`, `child_id text not null references public.children(id) on delete cascade`, `date date not null`, `kind text not null check (kind in ('time_changed','visit_added','visit_removed','status_changed'))`, `visit_id text`, `before_in time`, `before_out time`, `after_in time`, `after_out time`, `before_status public.attendance_status`, `after_status public.attendance_status`, `reason text not null default ''`, `corrected_at timestamptz not null default now()`, `corrected_by_id` with the same type and `on delete set null` reference as `documents.uploaded_by_id`. Indexes on `(child_id, date)` and `(corrected_at)`. RLS enabled; `admin_all` for `public.is_admin()`; `own_attendance_corrections` select policy copied from `own_attendance_visits` (join `children` on `family_id = public.current_family_id()`); `grant select, insert, update, delete ... to authenticated` like 0020. Joined to `supabase_realtime` with the `do $$ … pg_publication_tables` guard used in 0020.
  - `section_views` check: drop and recreate with every value now allowed (`'documents', 'messages', 'daily_reports', 'inquiries', 'schedule_changes', 'ro_guide'`, from 0022) plus `'attendance_corrections'`. Re-grep the migrations for later redefinitions first; the last one wins.
  - `valid_visit_set(p_visits)`: `immutable`, `set search_path = ''`, the style of `valid_schedule_blocks` in 0020. True only if: JSON array; each item has text `id`; `checkIn` matches `^([01]\d|2[0-3]):[0-5]\d$`; `checkOut` null or matching and **not earlier than** `checkIn` (the table's own `check_out >= check_in` rule, so an old equal-minute visit can pass through an edit untouched; the stricter "out after in" rule for changed visits lives in the app); items sorted by `checkIn` do not overlap (a visit's out ≤ the next in); at most one open item and it is last. (Mirrors `validateVisits` for the shape rules; the "touched", "future time" and "open on a past day" rules live only in the app; the future-date rule is enforced again in `correct_attendance_day`.)
  - `correct_attendance_day`: `language plpgsql`, `security invoker`, `set search_path = ''`. In order: raise unless `public.is_admin()`; raise if `p_date` is after today in `America/New_York`; take `pg_advisory_xact_lock(hashtext(p_child_id || ':' || p_date::text))`; build the day's current visits as `[{id, checkIn, checkOut}]` (`HH:mm`, ordered by `check_in`) and raise `'attendance_day_changed'` if it differs from `p_expected`; raise unless `valid_visit_set(p_visits)`; raise unless `p_status` agrees with `p_visits` (any open visit → `present`; visits all closed → `checked-out`; no visits → `absent` or `expected`); raise if `p_corrections` is empty or not an array; delete visits not in `p_visits`; write the rest in **two passes, closed visits first and the open one last**, so the one-open index is never violated mid-transaction; upsert `attendance` on `(child_id, date)` with `check_in` = earliest in, `check_out` = null if any open else latest out, `status = p_status`, `note = p_note` (keep the existing note when `p_note` is null); insert one `attendance_corrections` row per item of `p_corrections` with `reason = p_reason`, `corrected_by_id = auth.uid()`. `grant execute ... to authenticated`; `revoke ... from public`.
- [ ] **Step 4: Run** `npm test` — expect PASS.
- [ ] **Step 5: Report and stop.** Chris applies the migration to Supabase before any app code ships. Tell him which functions were created so he can try `correct_attendance_day` from the SQL editor against a test child.

---

### Task 3: Types, mappers, persistence and the store action

**Files:**
- Modify: `src/types.ts` (add `AttendanceCorrection`), `src/lib/database.types.ts` (table row + `SectionName`, ~L31, gains `'attendance_corrections'`), `src/lib/db.ts` (`toAttendanceCorrection`), `src/lib/persist.ts` (hydration read ~L196, new `correctAttendanceDay`), `src/store/useStore.ts` (state `attendanceCorrections`, hydration, realtime, action beside `markAbsent` ~L513)

**Interfaces:**
- Consumes: Task 1 types and functions; `commit(updater, sync)` as defined in `useStore.ts`; `applyHydration` (~L326).
- Produces:
  - `interface AttendanceCorrection { id: string; childId: string; date: string; kind: CorrectionKind; visitId: string | null; beforeIn: string | null; beforeOut: string | null; afterIn: string | null; afterOut: string | null; beforeStatus: AttendanceStatus | null; afterStatus: AttendanceStatus | null; reason: string; correctedAt: string }` (times `HH:mm`)
  - `persist.correctAttendanceDay(args: { childId: string; date: string; expected: VisitDraft[]; visits: VisitDraft[]; status: AttendanceStatus; note: string | null; reason: string; corrections: (CorrectionDraft & { id: string })[] }): Promise<unknown>` — one `supabase.rpc('correct_attendance_day', …)`, mapping to the function's JSON shapes.
  - `correctAttendanceDay: (input: { childId: string; date: string; visits: VisitDraft[]; whenNone: 'absent' | 'expected'; note: string; reason: string }) => boolean` — `false` (with an error toast, nothing changed) when `validateVisits` reports problems or the date is in the future; otherwise `true`.

- [ ] **Step 1:** Add the type, the row type and `toAttendanceCorrection` (strip seconds with `hhmm`). Add `attendanceCorrections: AttendanceCorrection[]` to the store, hydrate it from `attendance_corrections` (admin gets all, a parent gets their own through RLS), keep it in `emptyData`.
- [ ] **Step 2:** Find how realtime reaches the store (`startRealtime` in `useStore.ts`). If it lists tables, add `attendance_corrections`; if it listens to every table, change nothing and say so in the report.
- [ ] **Step 3:** Implement `correctAttendanceDay` through `commit(updater, sync)`. It reads the day's current visits (`visitsOn`) as `before`, runs `validateVisits` and `diffDay`, computes the `DaySummary`, and returns `false` with a toast when invalid or when `diffDay` is empty and the note is unchanged ("Nothing to change"). Updater: replaces that child's visits for the date, upserts the day's `attendance` row from `summarizeDay` (status per `whenNone`), prepends `AttendanceCorrection` rows with `uid('cor')` ids and `correctedAt: nowISO()`. Sync: `persist.correctAttendanceDay` with `expected` = the `before` visits. If the sync rejects, the existing failure toast shows and the store calls `applyHydration()` so the cache cannot keep an edit the database refused; the `attendance_day_changed` message maps to the toast "This day changed while you were editing. Reopen it to see the latest."
- [ ] **Step 4: Run** `npm run lint && npm run typecheck && npm test` — expect exit 0.
- [ ] **Step 5: Report and stop.**

---

### Task 4: The editor on the admin side

**Files:**
- Create: `src/components/AttendanceDayEditor.tsx`
- Modify: `src/pages/admin/AdminAttendance.tsx` (row actions ~L150+, the visits line ~L125), `src/pages/admin/AdminChildDetail.tsx` (history rows ~L195–215)

**Interfaces:**
- Consumes: `correctAttendanceDay`, `visitsOn`, `validateVisits`, `diffDay` (Tasks 1, 3); `attendanceCorrections` from the store.
- Produces: `AttendanceDayEditor` props — `childId: string`, `childName: string`, `date: string`, `open: boolean`, `onClose: () => void`, `focusVisitId?: string`.

- [ ] **Step 1:** Build the dialog with the console's existing dialog and form primitives (the delete-confirm dialog in `AdminMessages.tsx` ~L885 is the pattern). Contents: a header "Edit times — {child}, {date}"; one row per visit with In and Out `<input type="time" step="60">` (24h value, shown to the owner in the same 12-hour style `fmtTime` uses), a "Still here" checkbox that appears **only when `date` is today**, and a remove button; an "Add a visit" button (new row id `uid('vis')`); when there are no visits, a two-way choice "Absent" / "No record for this day", **required before saving** when the day previously had visits or was absent; a note field; a reason field labelled "Why? (optional) — parents will see this, word for word"; a live preview line per change in plain words ("Pickup time: 4:10 PM → 5:42 PM") built from `diffDay`; inline per-row messages from `validateVisits` mapped to plain sentences; Save disabled until there is a change and no problems; below, "Earlier corrections for this day" listing this day's `attendanceCorrections` with time and reason.
- [ ] **Step 2:** Save calls `correctAttendanceDay`; on `true`, close and toast "{first name}'s times corrected. Their family will see the change."; on `false`, stay open.
- [ ] **Step 3: AdminAttendance.** Add an "Edit times" button (pencil icon, accessible label) to **every** row of every date, beside the existing Check in / Check out / Absent buttons, which keep their current behaviour and their `isToday` disabling. When a past date's visit has no check-out, show a small "No check-out" chip that opens the editor focused on that visit's Out field.
- [ ] **Step 4: AdminChildDetail.** Give each attendance-history row the same edit button opening the same editor for that row's date.
- [ ] **Step 5: Run** `npm run lint && npm run typecheck && npm test && npm run build` — expect exit 0, only the known zod warnings.
- [ ] **Step 6: Report and stop.** Chris tries the exact bug on the real stack: check a test child in, leave them in, then open Edit times for that day and set the out time.

---

### Task 5: Parents see every correction

**Files:**
- Modify: `src/lib/unread.ts`, `src/layouts/ParentLayout.tsx` (nav array ~L35), `src/pages/parent/ParentAttendance.tsx` (rows ~L215–240), `src/pages/parent/ParentChildDetail.tsx` (~L226), `src/i18n/locales/en.json`, `es.json`, `vi.json`
- Create: `tests/correctionNotices.test.ts`, `tests/i18nParity.test.ts` (extend if it exists)

**Interfaces:**
- Consumes: `AttendanceCorrection` (Task 3); `useSectionSeen('attendance_corrections')` (the existing hook in `unread.ts`).
- Produces: `newAttendanceCorrections(corrections: readonly AttendanceCorrection[], seenAt: string | undefined, kidIds: ReadonlySet<string>): AttendanceCorrection[]` (a child in `kidIds`, `correctedAt` newer than `seenAt`); `correctionsFor(corrections: readonly AttendanceCorrection[], childId: string, date: string): AttendanceCorrection[]` (newest first); `UnreadCounts.attendance: number` (parent: count from `newAttendanceCorrections`; owner: always 0); `describeCorrection(c: AttendanceCorrection): { key: string; params: Record<string, string> }` (an i18n key plus its parameters, no language logic in the pure part).

- [ ] **Step 1: Write the failing tests** `tests/correctionNotices.test.ts`: `newAttendanceCorrections` keeps only children in the set and only rows newer than `seenAt`, and with `seenAt` undefined keeps all of that family's; a row for a child **not** in the set (another family) is never returned; `correctionsFor` filters child and date and sorts newest first; `describeCorrection` returns, for `time_changed` with `beforeOut null → afterOut '17:42'`, the key for "a missing pickup time was added" with `time: '17:42'`; with both times, the "changed from … to …" key with `from` and `to`; `visit_added`, `visit_removed`, and `status_changed` each map to their own key. `tests/i18nParity.test.ts`: load `en.json`, `es.json`, `vi.json`, flatten keys, assert the three key sets are identical.
- [ ] **Step 2: Run** `npm test` — expect FAIL.
- [ ] **Step 3: Implement** the three helpers in `unread.ts` (`describeCorrection` may live in `src/lib/attendanceEdit.ts` if `unread.ts` should stay about counts; keep it pure). Add `attendance` to `UnreadCounts` and to the early-return zero object; add `badge: 'attendance'` to the parent Attendance nav row (`ParentLayout.tsx` ~L35).
- [ ] **Step 4: i18n keys.** Add under `attendance.*` in all three locales: `correctedPill`, `correctedNew`, `correctionTimeChanged` ("Pickup time changed from {{from}} to {{to}}", and its drop-off/pick-up variants chosen by which time moved), `correctionTimeAdded`, `correctionVisitAdded`, `correctionVisitRemoved`, `correctionMarkedAbsent`, `correctionNoRecord`, `correctionReason` ("Note from {{name}}: {{reason}}"). Parents see times in their own 12-hour format via the existing `fmtTime`.
- [ ] **Step 5: ParentAttendance and ParentChildDetail.** On each day that has corrections, show a "Corrected" pill (and the "New" pill while `useSectionSeen('attendance_corrections')` says it is new), and under the day the plain sentence(s) from `describeCorrection` plus the owner's reason when there is one. Days with no corrections are unchanged (reports show only what was filled in). Parent totals continue to come from `visitMinutes`, so they update with the correction.
- [ ] **Step 6: Run** `npm run lint && npm run typecheck && npm test && npm run build` — expect exit 0.
- [ ] **Step 7: Report and stop.** Flag the es/vi strings for a native read.

---

### Task 6: Ro keeps up

**Files:**
- Modify: `api/_lib/ai/tools/records.ts` (new tool beside `attendanceSet` ~L83; export it in `recordTools` ~L439), `api/_lib/ai/execute.ts` (new executor beside `attendanceExecutor` ~L547; register it in the executor list ~L1685), `src/data/roGuide.ts` (attendance topic and `RO_GUIDE_UPDATED_AT`)

**Interfaces:**
- Consumes: `validateVisits`, `summarizeDay`, `diffDay` imported the way `api/_lib/ai/schedules.ts` imports `src/lib/schedule` (copy its import style, L12–24); `visitId()`, `stampTime()` from `records.ts`; `ctx.today`; `ctx.caller.db.rpc('correct_attendance_day', …)`.
- Produces: tool `attendance_correct`, tier `'medium'` (`ToolTier` in `api/_lib/ai/tools/kit.ts`), parameters `childId: string`, `date: string` (yyyy-MM-dd, required), `changes: { op: 'set' | 'add' | 'remove'; visitId?: string; checkIn?: string; checkOut?: string | null }[]`, `whenNone?: 'absent' | 'expected'`, `reason?: string`; executor tool name `'attendance.correct'`.

- [ ] **Step 1:** Implement `attendance_correct`. The description tells Ro: use it only when the owner **states the time**, never to guess or "round" one; use `attendance_set` for checking in or out right now; read the day first with `attendance_history` or `attendance_today`; the owner taps to approve; families will see the correction. At propose time it reads the day's visits, applies `changes` with the pure functions, runs `validateVisits` (refusing with the plain reason), and shows the card: child, date, each change as before → after, the reason, and "Their family will see this as a correction."
- [ ] **Step 2:** The executor re-reads the day at execution (never trusts the proposal), re-validates, builds the `p_corrections` ids with `uid('cor')`, and calls the RPC with `p_expected` = the visits it just read. `attendance_day_changed` returns a plain "That day changed since I looked — ask me again" result. Summary text names the child, date and what changed.
- [ ] **Step 3:** Mention the new tool in the `attendance_set` description ("to fix a time, use attendance_correct") without changing its behaviour. Update the attendance topic in `src/data/roGuide.ts` with a sample phrase ("Roxie, Ava's pickup on Friday was 5:42, not 6:10") and move `RO_GUIDE_UPDATED_AT` to the actual time of the change.
- [ ] **Step 4: Run** `npm run lint && npm run typecheck && npm test` — expect exit 0.
- [ ] **Step 5: Report and stop.**

---

### Task 7: Verify on the real stack and update the docs

**Files:**
- Modify: `CLAUDE.md` ("Schedules & attendance": the corrections editor and the changed "never erased silently" rule), `.claude/ARCHITECTURE.md` (the new table, function, and notification path)

- [ ] **Step 1: Run all gates** `npm run lint && npm run typecheck && npm test && npm run build` — expect exit 0; only the two known zod warnings.
- [ ] **Step 2: Manual acceptance (Chris; there is no seeded data).** With one test family and parent login created in the admin console: (a) reproduce the bug: check the child in, never out, then on a past date open Edit times and set the out time — the day shows checked-out in the admin and the parent portal, and the parent sees "Corrected" with the sentence and a "New" badge on Attendance; (b) add a missed second visit, then remove it — each shows to the parent; (c) enter out earlier than in, an overlapping visit, and a future time on today — each is refused with a plain message; (d) open the editor on one tab, check the child out on another, save the first — refused with "This day changed"; (e) remove the last visit and confirm the Absent / No record choice is forced; (f) a second parent login in another family sees nothing of this; (g) ask Roxie to change a pickup time to a stated time and confirm the card shows before → after before the tap.
- [ ] **Step 3: Update `CLAUDE.md` and `.claude/ARCHITECTURE.md`.**
- [ ] **Step 4: Report and stop** with files changed, command output, and Chris's acceptance results.
