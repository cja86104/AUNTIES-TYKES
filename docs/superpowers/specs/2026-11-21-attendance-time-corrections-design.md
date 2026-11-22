# Attendance time corrections — design

**Date:** 2026-11-21 · **Status:** awaiting Chris's review · **Plan:** `../plans/2026-11-21-attendance-time-corrections.md`

## What the owner asked for

"A way to manually edit time in and out." Chris's answers: **any date**, **edit everything**, and **every correction is shown to the parents**. The trigger: a child was never checked out (Chris forgot while testing), and today nothing can fix that — `checkIn` / `checkOut` only stamp the current time.

## Hard constraints

- One resolver, one set of times: `attendance_visits` (every arrival and departure) and `attendance` (the day summary: first in, latest out, status) must never disagree. Eastern time only (`DAYCARE_TIME_ZONE`).
- Live data. Additive migration, idempotent, applied **before** the app code ships.
- Owner rules: anything new gets a notification (nav badge, "New" pill); Ro keeps up (a Ro tool for corrections) and the Ro Guide moves with it; reports show only what was filled in.
- Parents see only their own children's corrections (RLS and client filter, mirroring `own_attendance_visits`).
- No billing effect: invoices are prefilled from the weekly rate, not from attendance.

## Decisions

- **D1 — "Never erased" becomes "never erased silently".** CLAUDE.md today says recorded times are never erased and absent is refused once times exist. "Edit everything" needs deleting visits, so the rule changes for the **editor only**: every change writes a correction row holding the before and after, so nothing is lost. The quick Absent button and Ro's `attendance_set` keep the old refusal unchanged.
- **D2 — Any date up to today.** Future dates are refused. Times later than now are refused on today.
- **D3 — What "everything" covers:** edit either time of any visit, add a missed visit, remove a wrong visit, switch a day with no visits between *Absent* and *No record*, and edit the day note. Only the first four create corrections; a note edit does not.
- **D4 — One atomic database function does the write** (`correct_attendance_day`). The console and Ro both call it, so there is one write path. It refuses to save if the day changed since the editor opened it (someone checked a child out on the tablet meanwhile).
- **D5 — Every saved edit notifies.** One correction row per change, no batching or delay. The parent sees a "Corrected" pill with a plain sentence, the owner's optional reason, and a "New" cue until opened.
- **D6 — The reason is optional and is shown to parents word for word**, so the editor says so next to the field.

## Non-goals

No approval workflow, no parent dispute button, no automatic forgotten-check-out reminders (a good follow-up), no change to the schedule resolver, no change to billing.

## Anti-goals

A day summary that disagrees with its visits. A correction a parent of another family can see. A stale editor overwriting a newer check-out. A deleted last visit leaving a ghost "present" day.
