# Private corrections + month calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Families never see that the owner corrected attendance; the owner's Family Calendar gains a month grid.

**Architecture:** Remove every parent-facing correction surface and drop the parent RLS read policy so the rows never reach a family's browser; the owner's editor and Ro keep the private history. Month view is a third tab on `AdminCalendar` backed by a pure, tested helper.

**Tech Stack:** Vite 5 + React 18 + TS strict, Supabase (Postgres RLS), Tailwind 3, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-17-private-corrections-and-month-calendar-design.md`

## Global Constraints

- `npm run lint`, `npm run typecheck`, `npm test` exit 0 with zero warnings; `npm run build` adds no warning beyond the two known zod ones.
- No `@ts-ignore`, `as any`, `eslint-disable`. No new dependencies.
- en / es / vi keep exact key parity (`tests/i18nParity.test.ts`).
- Chris commits; implementers do not run `git commit` or create branches.
- Pure `src/lib/*` helpers stay import-free except `import type`, so Node's test runner can load them.
- Safari on iPhone first: tap targets ≥ 44px (`min-h-[2.75rem]`), nothing hover-only.

## Review Focus

- A family that loaded the portal before the migration: after reload, no correction pill/badge/sentence anywhere (Task 1 removes the UI regardless of data).
- A multi-day closure that starts in the previous month (e.g. Nov 30 – Dec 2) must mark Dec 1–2 in December's grid (Task 3 test `entriesOnDay` spanning + AdminCalendar month range overlaps).
- Month starting on Sunday / ending on Saturday: no empty leading/trailing week (Task 3 test).
- Year rollover: ‹ from January goes to December of the prior year (Task 3 test `shiftMonth`).
- Deleting an entry while it is the selected day's only entry: the day list shows its empty line, the grid stays (Task 3 manual check).

---

### Task 1: Families see no corrections (UI, Ro, docs)

**Files:**
- Modify: `src/pages/parent/ParentAttendance.tsx`, `src/pages/parent/ParentChildDetail.tsx` — remove `AttendanceCorrectionNotes`, `correctionsFor`, `attendanceCorrections`, `useSectionSeen('attendance_corrections')` usage.
- Delete: `src/components/AttendanceCorrectionNotes.tsx`
- Modify: `src/lib/unread.ts` — parent `attendance: 0`; drop the corrections selector/imports.
- Modify: `src/lib/correctionNotices.ts` — remove `newAttendanceCorrections`; header comment says corrections are private to the owner.
- Modify: `tests/correctionNotices.test.ts` — remove the `newAttendanceCorrections` describe block.
- Modify: `src/i18n/locales/{en,es,vi}.json` — remove `attendance.correction*` keys (only that component used them; confirm with grep).
- Modify: `src/components/AttendanceDayEditor.tsx` — heading "What changed"; reason Field label "Private note", hint "Optional. Only you see this — families are never shown corrections."; toast description "Saved." / unchanged note path "The note was saved."; replace "Only the note changes, so the family is not notified." with "Only the note changes."; update the doc comment.
- Modify: `src/store/useStore.ts` comments (lines ~100, ~187) — corrections are the owner's private record.
- Modify: `api/_lib/ai/tools/records.ts` — description: "Corrections are private to the owner: families only see the corrected times, never that they were changed. Pass her reason in `reason` when she gives one; it is kept for her own records."; confirm label `'What changes'`.
- Modify: `api/_lib/ai/execute.ts` comment ~681 ("rows the family sees" → "the owner's private correction rows").
- Modify: `src/data/roGuide.ts` — replace the "Every correction is shown to that child's family…" line with "Corrections are private — families only see the corrected times, never that they were changed."; set `RO_GUIDE_UPDATED_AT` to the current Eastern time of the change.
- Modify: `CLAUDE.md` — Schedules & attendance bullet: parents no longer read corrections (owner request 2026-12-17, migration 0031).

- [ ] Step 1: Make the edits above.
- [ ] Step 2: `grep -rn "AttendanceCorrectionNotes\|newAttendanceCorrections\|family will\|family is told\|attendance.correction" src api tests` → no matches.
- [ ] Step 3: `npm run lint && npm run typecheck && npm test` → all exit 0.

### Task 2: Database — parents cannot read corrections

**Files:**
- Create: `supabase/migrations/0031_private_attendance_corrections.sql` — `drop policy if exists own_attendance_corrections on public.attendance_corrections;` with a header comment (why, date, owner request). `admin_all` untouched.
- Modify: `tests/attendanceCorrectionsMigration.test.ts` — add:

```ts
void it('0031 takes the parent read policy away, leaving admin_all', () => {
  const sql = readFileSync(join(dir, '0031_private_attendance_corrections.sql'), 'utf8')
  assert.match(sql, /drop policy if exists own_attendance_corrections on public\.attendance_corrections/)
  assert.doesNotMatch(sql, /create policy/)
  assert.doesNotMatch(sql, /admin_all/)
})
```
(`dir` / imports per the file's existing helpers.)

- [ ] Step 1: Write the test; run `npm test` → FAIL (file missing).
- [ ] Step 2: Create the migration; run `npm test` → PASS.
- [ ] Step 3: Chris applies 0031 to the Aunties Tykes Supabase project (same way as 0028–0030).

### Task 3: Month view on the admin Family Calendar

**Files:**
- Create: `src/lib/calendarMonth.ts`
- Create: `tests/calendarMonth.test.ts`
- Modify: `src/pages/admin/AdminCalendar.tsx`

**Interfaces (Produces):**
- `monthWeeks(month: string): (string | null)[][]` — `month` is `yyyy-MM`; Sunday-first weeks of `yyyy-MM-dd`, `null` for days outside the month.
- `shiftMonth(month: string, delta: number): string`
- `entriesOnDay<T extends { date: string; endsOn?: string }>(entries: readonly T[], day: string): T[]` — `date <= day <= (endsOn ?? date)`, input order kept.

- [ ] Step 1: Tests:
  - `monthWeeks('2026-12')` → 5 weeks; first week `[null, null, '2026-12-01', … '2026-12-05']`; last week ends `'2026-12-31', null, null`.
  - `monthWeeks('2026-02')` (Feb 1 2026 is a Sunday, 28 days) → exactly 4 weeks, no nulls.
  - `monthWeeks('2028-02')` includes `'2028-02-29'`.
  - `shiftMonth('2027-01', -1)` → `'2026-12'`; `shiftMonth('2026-12', 1)` → `'2027-01'`.
  - `entriesOnDay([{date:'2026-11-30', endsOn:'2026-12-02'}], '2026-12-02')` → 1 entry; `'2026-12-03'` → 0; single-day entry only on its date.
- [ ] Step 2: `npm test` → FAIL (module missing).
- [ ] Step 3: Implement with plain string/UTC-date math (no date-fns, import-free).
- [ ] Step 4: `npm test` → PASS.
- [ ] Step 5: AdminCalendar:
  - Tabs add `{ value: 'month', label: 'Month' }`. State `month` (init `todayISO().slice(0,7)`), `selectedDay` (init today).
  - Range for `month` tab: first to last day of `month` (overlap rule in `buildCalendar` already pulls in spanning events).
  - Move the existing entry `<Card>` JSX into a local `renderEntry(entry: CalendarEntry)` used by both list and month (no behavior change to the list).
  - Month UI: header row — ‹ button (`aria-label="Previous month"`), month title `fmtDate(\`${month}-01\`, 'MMMM yyyy')`, › button, "Today" outline button (jumps to current month + selects today). Weekday row S M T W T F S. Grid `grid-cols-7`; each day a `<button>` `min-h-[2.75rem]`, `aria-pressed` when selected, `aria-label` = full date + entry count; today ringed; selected filled; a day with a `closure` entry tinted rose; up to 3 dots in the entry tone (rose/amber/blue/slate/violet/green → bg-rose-500/amber-500/blue-500/slate-400/violet-500/emerald-500), "+n" when more.
  - Below the grid: heading `fmtDate(selectedDay, 'EEEE, MMMM d')`, then `entriesOnDay(entries, selectedDay).map(renderEntry)`, or "Nothing on this day." with an "Add to calendar" button that opens the modal with `startsOn = selectedDay`.
  - Changing month selects today if it is in that month, else the 1st.
  - The list's `EmptyState` is not shown on the month tab.
- [ ] Step 6: `npm run lint && npm run typecheck && npm test && npm run build` → exit 0, only the two known zod warnings.
- [ ] Step 7: Manual on iPhone Safari width (390px): grid fits without horizontal scroll; tapping a day lists it; edit/delete work from the day list; a range closure shows on each covered day.
