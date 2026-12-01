# Enrollment Types (Drop-in, Before & After) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Drop-in and Before & After as child statuses, show Active as Full Year, and let the owner price each booked drop-in day so invoice prefill bills attended, unbilled drop-in days exactly once.

**Architecture:** Two new `child_status` enum values join `ENROLLED_STATUSES`. A drop-in child is expected only on dates with a one-day change (`child_schedule_changes`), which gains `drop_in_amount` and `billed_invoice_id`. Invoice line items may carry `changeId`; an insert trigger on `invoices` marks those days billed in the same transaction, so console and Ro get it for free.

**Tech Stack:** Vite + React 18 + TS strict, Supabase Postgres/RLS, zustand write-through store, Node test runner, Ro tools in `api/_lib/ai/`.

**Spec:** `docs/superpowers/specs/2026-11-30-enrollment-types-design.md`

## Global Constraints

- No `@ts-ignore`, `as any`, `eslint-disable`; `npm run typecheck`, `npm run lint`, `npm test` all exit 0 with zero warnings after every task.
- Chris commits and pushes; no branches, no commits by the implementer. Each task ends with a stop for Chris's review.
- Stored status `active` is unchanged; only its label becomes "Full Year".
- Migrations are additive and idempotent; enum `add value` in its own file (pattern of 0025/0026). **Run migrations before pushing app code.**
- en / es / vi stay at exact key parity (`tests/i18nParity.test.ts`).
- Who is expected comes only from `resolveChildDay` in `src/lib/schedule.ts`.
- Drop-in price: required for a drop-in child's booked day, numeric >= 0, two decimals; not accepted for any other status. No Settings rate is used for drop-in.
- Ro Guide: update `src/data/roGuide.ts` and move `RO_GUIDE_UPDATED_AT` to the time of the change.

## Review Focus

1. A drop-in child checked in on a day that was never booked (walk-in): prefill must not bill it silently or invent a price — it adds nothing for that day and the toast/Ro reply names the date so she can add a line by hand. (Test in Task 5.)
2. Editing or removing a day that is already billed: refused in the console, in Ro, and by the database, so a billed price can't change under an issued invoice. (Tests in Tasks 1 and 4.)
3. Deleting an invoice: its drop-in days become billable again (`on delete set null`). (Test in Task 1.)
4. A family whose only enrolled children are drop-in has no weekly rate: prefill must not refuse for a missing weekly rate. (Test in Task 5.)
5. A child moved off Drop-in (e.g. to Full Year) who still has priced, attended, unbilled drop-in days: those days are still billed at their price — prefill reads priced changes, not the child's current status — so nothing she booked and the child attended is lost. (Test in Task 5.)

---

### Task 1: Migrations 0029 and 0030

**Files:**
- Create: `supabase/migrations/0029_enrollment_type_statuses.sql`
- Create: `supabase/migrations/0030_drop_in_pricing.sql`
- Test: `tests/dropInMigration.test.ts` (text assertions, same style as `tests/attendanceCorrectionsMigration.test.ts`)

**Interfaces:**
- Produces: enum values `drop_in`, `before_after`; columns `child_schedule_changes.drop_in_amount numeric(10,2) null check (>= 0)`, `child_schedule_changes.billed_invoice_id text null references invoices(id) on delete set null`; trigger `invoices_mark_drop_ins_billed` (AFTER INSERT) reading `line_items[*].changeId`; trigger `child_schedule_changes_billed_guard` (BEFORE UPDATE/DELETE) raising when `billed_invoice_id is not null`, except an update that only sets `billed_invoice_id` (from the invoice trigger or the FK set-null).

- [ ] **Step 1: Write the failing test** — asserts: 0029 contains `add value if not exists 'drop_in'` and `'before_after'`; 0030 contains both column adds with `if not exists`, `on delete set null`, `drop trigger if exists` before each `create trigger`, and the guard's error message `That drop-in day is already on an invoice`.
- [ ] **Step 2:** `npm test` → FAIL (files missing).
- [ ] **Step 3:** Write both migrations. Header comments explain why (pattern of 0025) and the deploy order.
- [ ] **Step 4:** `npm test` → PASS. Run both files against the Supabase SQL editor of a scratch project only if Chris provides one; otherwise note "SQL not executed" in the report.
- [ ] **Step 5:** Stop for Chris's review.

### Task 2: Statuses, labels, enrolled set

**Files:** `src/types.ts:77`, `src/lib/database.types.ts:26`, `src/lib/childStatus.ts`, `src/lib/schedule.ts:54`, `src/components/ui.tsx:131`, `src/pages/admin/AdminChildren.tsx:68-164`, `src/components/ChildForm.tsx` (status select), `src/i18n/locales/{en,es,vi}.json` (`status.*`), Test: `tests/childStatus.test.ts`

**Interfaces:**
- Produces: `ChildStatus = 'active' | 'summer_camp' | 'before_after' | 'drop_in' | 'waitlist' | 'unenrolled'`; `CHILD_STATUSES` in that order; `CHILD_STATUS_LABELS.active = 'Full Year'`, `before_after: 'Before & After'`, `drop_in: 'Drop-in'`; `ENROLLED_STATUSES = ['active','summer_camp','before_after','drop_in']`.

- [ ] **Step 1: Failing tests:** labels equal the values above; `isEnrolled('drop_in') === true`, `isEnrolled('before_after') === true`; `CHILD_STATUSES` order as above.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement; i18n: en `Full Year` / `Before & After` / `Drop-in`; es `Año completo` / `Antes y después` / `Por día`; vi `Cả năm` / `Trước và sau giờ học` / `Theo ngày`. Children page gets a tab and badge per new status (tone `blue`, like Summer Camp).
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npm run lint` → all 0.
- [ ] **Step 5:** Stop for Chris's review.

### Task 3: Resolver — drop-in is expected only when booked

**Files:** `src/lib/schedule.ts` (`DaySource`, `resolveChildDay`, header precedence comment), screens that label `source` (grep `'unscheduled'` in `src/pages`, `src/components`), `api/_lib/ai/schedules.ts` (words), Test: `tests/schedule.test.ts`

**Interfaces:**
- Produces: `DaySource` gains `'drop_in'`; for `status === 'drop_in'` with no one-day change → `day('not_expected', 'drop_in')`, checked after closure/exception and after the one-off change, before the weekly pattern. Ro word: "drop-in, not booked".

- [ ] **Step 1: Failing tests:** unbooked drop-in on a weekday with a weekly schedule set → `{state:'not_expected', source:'drop_in'}`; booked drop-in with blocks `[{start:'09:00',end:'15:00'}]` → expected with those blocks; drop-in on a closure date → `closed`; `buildDayRoster` puts an unbooked drop-in in neither main nor unscheduled lists.
- [ ] **Step 2–4:** FAIL → implement → all three commands 0.
- [ ] **Step 5:** Stop for Chris's review.

### Task 4: Price on a booked drop-in day (console + Ro)

**Files:** Create `src/lib/dropIn.ts`; modify `src/types.ts` (`ScheduleChange`), `src/lib/db.ts` (`toScheduleChange`, `fromScheduleChange` — never writes `billed_invoice_id`), `src/lib/database.types.ts`, `src/store/useStore.ts` (`saveScheduleChange`, `removeScheduleChange`), `src/components/ScheduleChangesPanel.tsx`, `api/_lib/ai/tools/schedules.ts` (`schedule_change_set`), `api/_lib/ai/execute.ts:943-1000`; Test: `tests/dropIn.test.ts`

**Interfaces:**
- Produces: `ScheduleChange.dropInAmount: number | null`, `ScheduleChange.billedInvoiceId: string | null`; `dropInPriceProblem(status: ChildStatus, blocks: ScheduleBlock[], amount: number | null): 'required' | 'not_drop_in' | 'invalid' | null` (required when status is `drop_in` and blocks non-empty; `not_drop_in` when amount given for other statuses; `invalid` when < 0, NaN, or more than 2 decimals); `isBilled(change): boolean`. `saveScheduleChange` input gains `dropInAmount: number | null`. Ro `schedule_change_set` gains optional `price` (number).

- [ ] **Step 1: Failing tests** for `dropInPriceProblem`: (`drop_in`, 1 block, null) → `'required'`; (`drop_in`, [], null) → null (an "off" day needs no price); (`active`, 1 block, 55) → `'not_drop_in'`; (`drop_in`, 1 block, -1) → `'invalid'`; (`drop_in`, 1 block, 55.555) → `'invalid'`; (`drop_in`, 1 block, 55) → null. `isBilled` true only with a billed id.
- [ ] **Step 2–3:** FAIL → implement. Panel shows a "Price for this day" field only for drop-in children; a billed day shows "On invoice INV-…" and its edit/remove controls are disabled. Store and Ro executor refuse to edit/remove a billed day with the same sentence as the DB guard. Ro tool description says: ask for the price, never guess it.
- [ ] **Step 4:** all three commands 0.
- [ ] **Step 5:** Stop for Chris's review.

### Task 5: Invoice prefill bills attended, unbilled drop-in days

**Files:** `src/lib/invoiceLines.ts`, `src/types.ts` (`LineItem.changeId?: string`), `src/pages/admin/AdminInvoices.tsx:148-178`, `api/_lib/ai/tools/billing.ts:370-460`, `api/_lib/ai/execute.ts` (`readPendingInvoice` keeps `changeId`); Test: `tests/invoiceLines.test.ts`

**Interfaces:**
- Consumes: `ScheduleChange` (Task 4), `AttendanceVisit`.
- Produces: `DraftLineItem.changeId?: string`; `dropInLines(input: { changes: ScheduleChange[]; visits: AttendanceVisit[]; childNames: Record<string,string> }): { lines: DraftLineItem[]; unpricedVisitDates: string[] }` — one line per change with `dropInAmount !== null`, `billedInvoiceId === null`, and a visit for that child on that date; label `"<Name> — Drop-in <Tue Dec 2>"`, qty 1, unit = amount, `changeId` set; sorted by date then name. `unpricedVisitDates`: dates a drop-in child has a visit but no priced change.
- Weekly tuition uses enrolled children excluding `drop_in`; the weekly-rate refusal applies only when that list is non-empty.

- [ ] **Step 1: Failing tests:** child now `active` with a priced, attended, unbilled day → still one drop-in line; two priced days, one attended → one line at its price with `changeId`; billed day excluded; no-show excluded; walk-in visit with no change → no line, date in `unpricedVisitDates`; family with only drop-in children and no weekly rate → drop-in lines produced (page/Ro do not refuse); mixed family → tuition lines for non-drop-in + drop-in lines.
- [ ] **Step 2–3:** FAIL → implement; page toast and Ro reply list `unpricedVisitDates` when non-empty.
- [ ] **Step 4:** all three commands 0.
- [ ] **Step 5:** Stop for Chris's review.

### Task 6: Ro wording, Ro Guide, docs, final check

**Files:** `api/_lib/ai/tools/families.ts:266`, `api/_lib/ai/tools/familyEdits.ts:622,640,758,874`, `api/_lib/ai/tools/reads.ts:363`, `src/data/roGuide.ts` (+ `RO_GUIDE_UPDATED_AT`), `src/pages/admin/AdminFamilyDetail.tsx:173,401` ("Active or Summer Camp" copy), `CLAUDE.md` (Schedules & attendance, Payments), `.claude/ARCHITECTURE.md`, `AI-ADMIN-ASSISTANT-PLAN.md` §3.

- [ ] **Step 1:** Update every status list/description to the six statuses; guide examples "Put Leo in Drop-in", "Book Leo Tuesday 9 to 3, $55", "Put Mia in Before & After".
- [ ] **Step 2:** CLAUDE.md: drop-in rule in the resolver precedence, drop-in billing + billed guard, deploy order for 0029/0030.
- [ ] **Step 3:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` → 0 (only the two known zod Rollup warnings).
- [ ] **Step 4:** Final whole-change review; report files changed, commands, results, limitations; stop for Chris.
