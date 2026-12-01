# Enrollment types: Drop-in and Before & After — design

Date: 2026-11-30 · Status: awaiting Chris's approval

## Why
The owner runs four kinds of enrollment: Full Year, Summer Camp, Drop-in and
Before & After. The app has the first two (as `active` and `summer_camp`).
Drop-in prices change, so she types the price each time she books a day.

## Goals
- Two new child statuses: `drop_in` and `before_after`. `active` is shown as
  **Full Year** (stored value unchanged, so no existing row changes).
- Drop-in: expected only on days she (or Ro) books; each booked day carries a
  price she types. Prefill bills each booked day the child was checked in, at
  that day's price, and never bills a day twice.
- Before & After: a label only. Times are entered per child by her or Ro with
  the existing schedule editor and Ro's schedule tools (times vary by child).

## Non-goals / anti-goals
- No Settings rate used for drop-in. No prefilled Before & After times.
- No second way of saying "a child is coming on a date" (that is why the price
  lives on the existing one-day change, approach A).
- No change to how Full Year / Summer Camp children are expected or billed.

## Approaches considered
- **A (chosen by Chris): price on the existing one-day schedule change.** The
  roster, calendar, parent portal and Ro already read these rows.
- B: a separate drop-in-days table and screen. Rejected: every reader would need
  to learn a second source of "who is coming", which can disagree with the first.

## Design
1. **Migration 0029** (additive, idempotent; enum values in their own file as
   with 0025/0026):
   - `child_status` gains `drop_in` and `before_after`.
   - `child_schedule_changes` gains `drop_in_amount numeric(10,2) null`
     (>= 0) and `billed_invoice_id text null references invoices(id)
     on delete set null` (deleting an invoice makes its days billable again).
   - Invoice line items may carry `changeId`. A trigger on invoice insert sets
     `billed_invoice_id` on those changes in the same transaction, so saving an
     invoice and marking its days billed cannot half-happen, from the console
     or from Ro.
2. **Enrolled:** `ENROLLED_STATUSES` adds both. Daily reports, Ro's lists,
   documents audience all follow automatically.
3. **Resolver** (`resolveChildDay`): a `drop_in` child with no one-day change on
   a date is `not_expected` with a new reason `drop_in` (shown as "Drop-in — not
   booked"), never "schedule unknown". A booked day resolves exactly as today.
4. **Booking a drop-in day** (ScheduleChangesPanel + Ro `schedule_change_set`):
   for a drop-in child, a price is required; for any other child the field is
   not shown and not accepted.
5. **Invoice prefill** (console + Ro `invoice_create` with `tuition: true`):
   weekly-rate tuition for enrolled children except drop-in; plus one line per
   unbilled drop-in day that has a recorded check-in, at that day's price,
   labelled "Leo — drop-in Tue Dec 2". A family with only drop-in children
   needs no weekly rate.
6. **UI:** status dropdown and Children filter tabs/badges for both statuses;
   label `Active` → `Full Year` everywhere it is shown (`CHILD_STATUS_LABELS`).
7. **Ro + Ro Guide:** tool descriptions list the new statuses and the drop-in
   price; guide examples ("Put Leo in Drop-in", "Book Leo Tuesday 9 to 3, $55");
   `RO_GUIDE_UPDATED_AT` moved forward.
8. **Tests:** resolver (drop-in unbooked / booked), prefill lines (drop-in only,
   mixed family, already-billed and no-show days excluded), status labels.
9. **Docs:** CLAUDE.md (schedules + billing sections), ARCHITECTURE.md.

## Calls I made (Chris to check)
- Only days with a recorded check-in are billed; a booked no-show is not.
- Parents already see their children's one-day changes, so they will see the
  drop-in price on the booked day.
- Deploy order: run migration 0029 **before** pushing the app code.

## Left to the builder
Exact wording of labels and toasts, test file layout, component placement.
