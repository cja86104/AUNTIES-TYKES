-- ============================================================================
-- 0028 — Correcting attendance times, and telling the family.
--
-- The owner can now fix a check-in or check-out on any day up to today: change
-- a time, add a missed visit, remove a wrong one, or switch a day with no
-- visits between "absent" and "no record". Every change is kept as a row in
-- attendance_corrections, and the child's family can read those rows, so a
-- correction is never silent.
--
--   1. attendance_corrections — one row per change: before and after.
--   2. valid_visit_set(jsonb) — the shape rules for a day's visits, mirroring
--      src/lib/attendanceEdit.ts (the "touched", "future time" and "open on a
--      past day" rules live only in the app).
--   3. correct_attendance_day(...) — writes the visits, the day summary and the
--      correction rows in ONE transaction. The console and Ro both call it.
--      It refuses to save if the day changed since the editor read it
--      ('attendance_day_changed'), so a stale editor cannot overwrite a
--      check-out made on the tablet in the meantime.
--   4. section_views gains 'attendance_corrections' for the parent "New" cue.
--
-- Rules that stay: check_out >= check_in; at most one open visit per child per
-- day (0020). That unique index is not deferrable, so the function writes
-- closed visits first and the open one last.
--
-- Additive only, on live data: nothing existing is altered except the
-- section_views check, which keeps every value it allowed before.
-- Idempotent: safe to run more than once.
-- APPLY THIS BEFORE deploying the app code that calls correct_attendance_day.
-- ============================================================================

-- ------------------------- 1. attendance_corrections -------------------------

create table if not exists public.attendance_corrections (
  id              text        primary key,
  child_id        text        not null references public.children(id) on delete cascade,
  date            date        not null,
  kind            text        not null
                  check (kind in ('time_changed', 'visit_added', 'visit_removed', 'status_changed')),
  -- No foreign key: a removed visit's row is gone, its correction stays.
  visit_id        text,
  before_in       time,
  before_out      time,
  after_in        time,
  after_out       time,
  before_status   public.attendance_status,
  after_status    public.attendance_status,
  reason          text        not null default '',
  corrected_at    timestamptz not null default now(),
  corrected_by_id uuid        references public.profiles(id) on delete set null
);

create index if not exists attendance_corrections_child_date_idx
  on public.attendance_corrections (child_id, date);
create index if not exists attendance_corrections_corrected_at_idx
  on public.attendance_corrections (corrected_at);

alter table public.attendance_corrections enable row level security;

drop policy if exists admin_all                   on public.attendance_corrections;
drop policy if exists own_attendance_corrections  on public.attendance_corrections;

create policy admin_all on public.attendance_corrections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Mirrors own_attendance_visits: a parent reads only their own children's.
create policy own_attendance_corrections on public.attendance_corrections
  for select to authenticated using (
    exists (
      select 1 from public.children c
      where c.id = attendance_corrections.child_id
        and c.family_id = public.current_family_id()
    )
  );

grant select, insert, update, delete on public.attendance_corrections to authenticated;

-- ---------------------------- 2. valid_visit_set ----------------------------
-- p_visits: [{ "id": text, "checkIn": "HH:mm", "checkOut": "HH:mm" | null }].
-- True only if every item has a unique text id, a valid checkIn, and a checkOut
-- that is null or valid and not earlier than the checkIn (the table's own
-- rule, so an old equal-minute visit can pass through an edit untouched);
-- sorted by checkIn the visits do not overlap; and an open visit is the last.

create or replace function public.valid_visit_set(p_visits jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  item      jsonb;
  b_in      text;
  b_out     text;
  prev_out  text    := null;
  prev_open boolean := false;
  seen_ids  text[]  := '{}';
  pattern   constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  if p_visits is null or jsonb_typeof(p_visits) <> 'array' then
    return false;
  end if;

  for item in
    select t.value from jsonb_array_elements(p_visits) as t(value)
    order by t.value->>'checkIn', t.value->>'id'
  loop
    if jsonb_typeof(item) <> 'object' then return false; end if;
    if jsonb_typeof(item->'id') is distinct from 'string' or (item->>'id') = '' then return false; end if;
    if (item->>'id') = any (seen_ids) then return false; end if;
    seen_ids := seen_ids || (item->>'id');

    if jsonb_typeof(item->'checkIn') is distinct from 'string' then return false; end if;
    b_in := item->>'checkIn';
    if b_in !~ pattern then return false; end if;

    if not (item ? 'checkOut') then return false; end if;
    if jsonb_typeof(item->'checkOut') = 'null' then
      b_out := null;
    elsif jsonb_typeof(item->'checkOut') = 'string' then
      b_out := item->>'checkOut';
      if b_out !~ pattern or b_out < b_in then return false; end if;
    else
      return false;
    end if;

    if prev_open then return false; end if;
    if prev_out is not null and prev_out > b_in then return false; end if;
    prev_open := (b_out is null);
    prev_out  := b_out;
  end loop;

  return true;
end;
$$;

-- ------------------------- 3. correct_attendance_day ------------------------
-- p_expected: the day's visits as the editor read them (same shape as
--             p_visits). If they no longer match, nothing is saved.
-- p_visits:   the day's visits as they should now be.
-- p_status:   present / checked-out must agree with p_visits; with no visits it
--             is absent or expected.
-- p_note:     the day's note; NULL keeps the existing one.
-- p_corrections: [{ id, kind, visitId, beforeIn, beforeOut, afterIn, afterOut,
--             beforeStatus, afterStatus }]. May be empty only when the visits
--             are unchanged and p_note is a new note.

create or replace function public.correct_attendance_day(
  p_child_id    text,
  p_date        date,
  p_expected    jsonb,
  p_visits      jsonb,
  p_status      public.attendance_status,
  p_note        text,
  p_reason      text,
  p_corrections jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  today      date := (now() at time zone 'America/New_York')::date;
  on_file    jsonb;
  expected   jsonb;
  wanted     jsonb;
  item       jsonb;
  first_in   time;
  last_out   time;
  any_open   boolean;
  n_visits   integer;
  pass       integer;
  touched    integer;
begin
  -- `is not true`, so a NULL answer (no signed-in user) is refused too.
  if public.is_admin() is not true then
    raise exception 'correct_attendance_day: only the owner can correct attendance';
  end if;
  if p_date > today then
    raise exception 'correct_attendance_day: % is in the future', p_date;
  end if;

  -- One correction per child-day at a time.
  perform pg_advisory_xact_lock(hashtext(p_child_id || ':' || p_date::text));

  -- The day as it is now, against the day as the editor saw it.
  select coalesce(jsonb_agg(
           jsonb_build_object('id', v.id, 'checkIn', left(v.check_in::text, 5), 'checkOut', left(v.check_out::text, 5))
           order by v.check_in, v.id), '[]'::jsonb)
    into on_file
    from public.attendance_visits v
   where v.child_id = p_child_id and v.date = p_date;

  select coalesce(jsonb_agg(
           jsonb_build_object('id', e->>'id', 'checkIn', e->>'checkIn', 'checkOut', e->>'checkOut')
           order by e->>'checkIn', e->>'id'), '[]'::jsonb)
    into expected
    from jsonb_array_elements(coalesce(p_expected, '[]'::jsonb)) e;

  if on_file is distinct from expected then
    raise exception 'attendance_day_changed';
  end if;

  if not public.valid_visit_set(p_visits) then
    raise exception 'correct_attendance_day: those visits are not a valid day (overlap, an open visit that is not last, or a bad time)';
  end if;

  n_visits := jsonb_array_length(p_visits);
  select exists (select 1 from jsonb_array_elements(p_visits) e where e->>'checkOut' is null) into any_open;

  if n_visits = 0 then
    if p_status not in ('absent', 'expected') then
      raise exception 'correct_attendance_day: a day with no visits is absent or has no record';
    end if;
  elsif any_open then
    if p_status <> 'present' then
      raise exception 'correct_attendance_day: a child still here is present';
    end if;
  elsif p_status <> 'checked-out' then
    raise exception 'correct_attendance_day: a child who has left is checked out';
  end if;

  -- A change to the times or the status must say what changed. The one change
  -- with no correction is the day's note on its own: same visits, a new note.
  if p_corrections is null or jsonb_typeof(p_corrections) <> 'array' then
    raise exception 'correct_attendance_day: corrections must be a list';
  end if;
  if jsonb_array_length(p_corrections) = 0 then
    select coalesce(jsonb_agg(
             jsonb_build_object('id', e->>'id', 'checkIn', e->>'checkIn', 'checkOut', e->>'checkOut')
             order by e->>'checkIn', e->>'id'), '[]'::jsonb)
      into wanted
      from jsonb_array_elements(p_visits) e;
    if p_note is null or wanted is distinct from expected then
      raise exception 'correct_attendance_day: there is nothing to correct';
    end if;
  end if;

  -- Visits: drop the removed ones, then write closed visits before the open
  -- one so the one-open-visit index is never violated mid-transaction.
  delete from public.attendance_visits v
   where v.child_id = p_child_id and v.date = p_date
     and v.id not in (select e->>'id' from jsonb_array_elements(p_visits) e);

  for pass in 1..2 loop
    for item in
      select e from jsonb_array_elements(p_visits) e
       where ((e->>'checkOut') is not null) = (pass = 1)
    loop
      insert into public.attendance_visits as v (id, child_id, date, check_in, check_out)
      values (item->>'id', p_child_id, p_date, (item->>'checkIn')::time, (item->>'checkOut')::time)
      on conflict (id) do update
        set check_in = excluded.check_in, check_out = excluded.check_out
        where v.child_id = excluded.child_id and v.date = excluded.date;
      get diagnostics touched = row_count;
      if touched <> 1 then
        raise exception 'correct_attendance_day: visit % belongs to another day', item->>'id';
      end if;
    end loop;
  end loop;

  -- The day summary: first arrival, latest departure (none while someone is here).
  select min((e->>'checkIn')::time), max((e->>'checkOut')::time)
    into first_in, last_out
    from jsonb_array_elements(p_visits) e;
  if any_open then last_out := null; end if;

  insert into public.attendance as a (id, child_id, date, status, check_in, check_out, note)
  values ('att_' || gen_random_uuid()::text, p_child_id, p_date, p_status, first_in, last_out, coalesce(p_note, ''))
  on conflict (child_id, date) do update
    set status    = excluded.status,
        check_in  = excluded.check_in,
        check_out = excluded.check_out,
        note      = case when p_note is null then a.note else p_note end;

  -- What the family will be shown.
  for item in select e from jsonb_array_elements(p_corrections) e loop
    insert into public.attendance_corrections
      (id, child_id, date, kind, visit_id, before_in, before_out, after_in, after_out,
       before_status, after_status, reason, corrected_by_id)
    values
      (item->>'id', p_child_id, p_date, item->>'kind', item->>'visitId',
       (item->>'beforeIn')::time, (item->>'beforeOut')::time,
       (item->>'afterIn')::time, (item->>'afterOut')::time,
       (item->>'beforeStatus')::public.attendance_status, (item->>'afterStatus')::public.attendance_status,
       coalesce(p_reason, ''), auth.uid());
  end loop;
end;
$$;

revoke execute on function public.correct_attendance_day(text, date, jsonb, jsonb, public.attendance_status, text, text, jsonb) from public, anon;
grant  execute on function public.correct_attendance_day(text, date, jsonb, jsonb, public.attendance_status, text, text, jsonb) to authenticated;

-- ------------------------- 4. section_views marker --------------------------

alter table public.section_views drop constraint if exists section_views_section_check;

alter table public.section_views
  add constraint section_views_section_check
  check (section in ('documents', 'messages', 'daily_reports', 'inquiries', 'schedule_changes', 'ro_guide', 'attendance_corrections'));

-- --------------------------- 5. realtime delivery ---------------------------
-- Realtime runs each row through the table's RLS SELECT policy for the
-- subscriber's JWT, so a parent's tab only hears about their own children.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'attendance_corrections'
  ) then
    alter publication supabase_realtime add table public.attendance_corrections;
  end if;
end $$;
