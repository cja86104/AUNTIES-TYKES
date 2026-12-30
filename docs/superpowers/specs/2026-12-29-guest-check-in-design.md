# Guest (drop-in) check-in: design

Date: 2026-12-29 · Status: approved by Chris in chat, with two changes to the
first outline: a guest is never linked to a family or a regular child, and she
charges for guests.

## Why
Children who are not enrolled sometimes come for a day. She needs a true record
of who was in the house, a daily log for them, what she charged, and control
over which families can see any of it.

## Goals
- Add a guest for today or any past day: name, time in, time out, a note.
- Check in and out, edit and delete, like the other children. Time changes keep
  her private history (before, after, reason).
- A daily log with the same sections, photos and incident form.
- A price typed per guest day (prices change), and whether it has been paid.
- One "who can see it" choice per guest day, covering attendance and log:
  Only me (default), Choose families, Every family. Changeable any time.
- Ro can do all of it, with the usual confirm tap.

## Non-goals
- No link to a family, a regular child, a schedule or an invoice.
- No guest directory. The form suggests names used before; nothing is merged.
- No parent login, acknowledgement or statement for a guest's own parent.
- The unfinished Drop-in enrollment type (migrations 0029/0030) is untouched.

## Approaches
- **A (chosen): separate guest tables.** Nothing that works today changes.
- B: a hidden "guest family" holding child records. Rejected: guests would leak
  into enrollment, schedules, billing and Ro's lists.
- C: a note on another child's day. Rejected: no real times, log or price, and
  a drop-in is not tied to anyone.

## Design
**Data (migration 0032, additive only).**
- `guest_days`: one guest, one stay, one day. Back later the same day = a
  second entry. Holds only what a chosen family may see.
- `guest_logs`: that day's log, at most one per entry.
- `guest_private`: owner only. Allergies, emergency contact, private note,
  incident, price, paid date and method. Separate because row security works on
  whole rows: anything in a shared row reaches a family's browser.
- `guest_corrections`: owner only, one row per changed time.
- Writes go through `save_guest` and `save_guest_log`, each one transaction.
  `save_guest` refuses when the entry changed since it was read.
- `family_can_see(visible, audience)` is the one visibility rule, used by the
  row policies and the photo policy.

**Money.** Price and paid status live on the guest entry. Billing gets its own
"Drop-in guests" card (charged, paid, still owed), kept out of the family
invoice totals because an invoice must belong to a family. No price typed shows
as "No price yet", never as $0.

**Notices.** Families: a "Guest" card with a New pill and a nav badge on
Attendance. Owner: a dashboard line for guests still here, unpaid or unpriced.

## Calls made here (Chris to check)
- Photos on a guest's log are shared with whichever families she picks; the
  form says so next to the upload. Incidents are never shared.
- Hiding an entry stops access at once in the database, but a family tab that
  is already open keeps showing it until its next refresh. Documents already
  behave this way.
- Deleting a guest deletes their log, price and history, after a confirm.

## Left to the builder
Exact wording of labels and toasts, and component layout.
