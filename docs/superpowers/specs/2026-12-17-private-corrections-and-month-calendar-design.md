# Private attendance corrections + month view on the Family Calendar

Date: 2026-12-17 · Approved by Chris in chat (client requests from the owner)

## Intent

1. The owner does not want families told when she edits attendance or drop-off
   times. In her words: "i don't want the families to be told that i had to edit
   their attendance and drop off times." Chris: "they should not see any edit
   notices." Families simply see the corrected times as the day's record.
2. In her (admin) Family Calendar she wants to view the whole month as well as
   the existing list.

## Goals

- Families see no sign of a correction anywhere: no "Corrected" pill, no
  Attendance nav badge, no before → after sentence, no reason.
- Families cannot read correction rows at all (not only hidden on screen): the
  parent RLS read policy on `attendance_corrections` is dropped.
- The owner keeps the full private history (before/after, reason, who, when) in
  the day editor, and Ro keeps correcting through `correct_attendance_day`.
- Admin Family Calendar gets a month grid alongside the list.

## Non-goals

- No change to how corrections are made (`correct_attendance_day`, migration
  0028, `attendanceEdit.ts`), nor to the corrected times families already see.
- No month view on the parent calendar (she asked for her calendar).
- No new dependencies.

## Anti-goals

- Any remaining family-facing hint that a time was edited.
- Breaking the list view or the add/edit/delete flow on the calendar.

## Approaches considered

- **Hide in the parent UI only.** Smallest, but the rows still download to the
  family's browser and are readable in dev tools. Rejected: does not meet "not
  told".
- **Hide in UI + drop the parent RLS read policy (chosen).** Families' load and
  realtime return no correction rows; the UI code that showed them is removed.
- **Delete corrections / stop recording them.** Loses the owner's private audit
  trail. Rejected.

Calendar:
- **Month as a third tab beside Upcoming / Past (chosen)** — reuses the
  existing `Tabs` control and the same entry cards; one more tap target.
- Separate List | Month switch above the tabs — two rows of toggles on a phone.
  Rejected as more clutter for the same result.

## Design

### Part A — private corrections (code)
- Parent pages (`ParentAttendance`, `ParentChildDetail`) stop rendering
  `AttendanceCorrectionNotes`; the component and its parent-only i18n keys
  (`attendance.correction*`, all three locales) are removed. Parent
  `unread.attendance` goes to 0 (the corrections count is removed).
- `correctionNotices.ts` keeps `correctionsFor` and `describeCorrectionEnglish`
  (used by the owner's editor and Ro); `newAttendanceCorrections` goes (its only
  caller was the parent badge) with its tests.
- Day editor wording: preview heading "What changed"; reason box becomes
  "Private note (optional)" with hint "Only you see this."; the save toast and
  the "only the note changes" line no longer mention the family.
- Ro: `attendance_correct` description says corrections are private to the
  owner; confirm-card label "What changes" instead of "Their family is told".
  Ro Guide line updated and `RO_GUIDE_UPDATED_AT` moved forward.
- Store comment and CLAUDE.md "Schedules & attendance" rule updated.

### Part B — database
- Migration `0031_private_attendance_corrections.sql`: drop policy
  `own_attendance_corrections`. `admin_all` stays. The `section_views`
  value `'attendance_corrections'` stays (harmless; removing it would need a
  check-constraint rewrite for no benefit). Chris applies it to Supabase.
- Drift-guard test asserts the new migration drops the parent policy.

### Part C — month view (admin calendar)
- Tabs: Upcoming (count) · Past · Month.
- Month: header with ‹ month name › and a "Today" button; a Sun–Sat grid of
  the month (leading/trailing days blank). Each day shows up to 3 colored dots
  in the entry's existing tone; a closure day is tinted rose; today is ringed.
  A multi-day event marks every day it covers.
- Tapping a day selects it (defaults to today in the current month, else the
  1st) and lists that day's entries below the grid with the same cards, edit and
  delete as the list.
- Pure helper `src/lib/calendarMonth.ts` (grid weeks + entries covering a day),
  unit-tested. Safari/iPhone first: 44px tap targets, no hover-only info.

## Left to the builder
- Exact dot colors per tone (map from the existing Badge tones).
