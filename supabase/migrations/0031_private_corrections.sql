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
-- (Its body still carries the 0028 comment "What the family will be shown";
-- that comment is stale and is not recreated here just to reword it.)
--
-- The table also leaves the realtime publication. Realtime does not run RLS on
-- DELETE events, so a family's tab could otherwise hear that a correction row
-- went away (only its id). The owner's other tabs still refresh after a
-- correction: correct_attendance_day writes attendance and attendance_visits,
-- which stay in the publication.
-- ============================================================================

drop policy if exists own_attendance_corrections on public.attendance_corrections;

do $$
begin
  if exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'attendance_corrections'
  ) then
    alter publication supabase_realtime drop table public.attendance_corrections;
  end if;
end $$;
