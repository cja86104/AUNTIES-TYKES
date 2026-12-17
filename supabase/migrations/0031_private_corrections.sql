-- ============================================================================
-- 0031 — Attendance corrections are the owner's private record.
--
-- Owner request, 2026-12-17: families must not be told when she edits their
-- child's check-in or check-out times. The parent portal no longer shows any
-- correction notice, and this takes away the family read policy added in 0028,
-- so correction rows never reach a family's browser — not on load and not over
-- realtime (realtime runs each row through the table's SELECT policy).
--
-- Families still see the corrected times themselves (attendance and
-- attendance_visits are unchanged). The owner's own policy from 0028 is left
-- as it is: she keeps the full before / after, reason, who and when, and
-- correct_attendance_day (0028) keeps writing them for the console and Ro.
-- ============================================================================

drop policy if exists own_attendance_corrections on public.attendance_corrections;
