-- ============================================================================
-- 0032 — Guests: a drop-in child who is not enrolled.
--
-- A guest belongs to no family and is linked to no other child. The owner adds
-- one for a day, checks them in and out, writes a log, types a price, and picks
-- which families (if any) can see the entry.
--
--   1. family_can_see(visible, audience) — the one visibility rule.
--   2. guest_days        — one stay on one day. ONLY what a chosen family may see.
--   3. guest_logs        — that entry's daily log. Follows guest_days' audience.
--   4. guest_private     — owner only: allergies, emergency contact, private
--                          note, incident, price, paid.
--   5. guest_corrections — owner only: every changed time, before and after.
--   6. save_guest(...)     writes 2, 4 and 5 in one transaction.
--   7. save_guest_log(...) writes 3 and the incident in one transaction.
--   8. storage policy for photos on a shared log.
--   9. section_views gains 'guests' for the families' "New" cue.
--  10. realtime for 2 and 3 only.
--
-- Row security works on whole rows, so a private field may NEVER be added to
-- guest_days or guest_logs: it would reach a family's browser. It goes in
-- guest_private.
--
-- Additive only, on live data: no existing table, row or policy changes, except
-- the section_views check, which keeps every value it allowed before.
-- Idempotent: safe to run more than once.
-- APPLY THIS BEFORE deploying the app code that reads these tables.
-- ============================================================================

-- ---------------------------- 1. family_can_see -----------------------------
-- NULL audience = every family. False for anyone with no family (the owner has
-- her own policy) and never NULL.

create or replace function public.family_can_see(p_visible boolean, p_audience text[])
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    p_visible
    and public.current_family_id() is not null
    and (p_audience is null or public.current_family_id() = any (p_audience)),
    false
  );
$$;

revoke execute on function public.family_can_see(boolean, text[]) from public, anon;
grant  execute on function public.family_can_see(boolean, text[]) to authenticated;

-- ------------------------------ 2. guest_days -------------------------------

create table if not exists public.guest_days (
  id                  text        primary key,
  name                text        not null check (btrim(name) <> ''),
  date                date        not null,
  check_in            time        not null,
  -- NULL while the guest is still here.
  check_out           time,
  note                text        not null default '',
  visible_to_parents  boolean     not null default false,
  -- NULL = every family. Never an empty array; "nobody" is visible_to_parents = false.
  audience_family_ids text[],
  -- When a family last gained access; drives their "New" cue.
  shared_at           timestamptz,
  -- Goes up by one on every save; save_guest refuses a stale one.
  version             integer     not null default 1,
  created_at          timestamptz not null default now(),
  constraint guest_days_order_ck check (check_out is null or check_out >= check_in),
  constraint guest_days_audience_nonempty_ck
    check (audience_family_ids is null or cardinality(audience_family_ids) > 0)
);

create index if not exists guest_days_date_idx on public.guest_days (date);

alter table public.guest_days enable row level security;

drop policy if exists admin_all         on public.guest_days;
drop policy if exists shared_guest_days on public.guest_days;

create policy admin_all on public.guest_days
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy shared_guest_days on public.guest_days
  for select to authenticated
  using (public.family_can_see(visible_to_parents, audience_family_ids));

-- ------------------------------ 3. guest_logs -------------------------------

create table if not exists public.guest_logs (
  guest_id   text        primary key references public.guest_days(id) on delete cascade,
  meals      text        not null default '',
  naps       text        not null default '',
  potty      text        not null default '',
  mood       text        not null default '',
  activities text[]      not null default '{}',
  notes      text        not null default '',
  -- [{ storagePath, fileName, size }], as on daily_logs (0016).
  attachments jsonb      not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  author     text        not null default '',
  -- When first posted; an edit keeps it, as on daily_logs.
  created_at timestamptz not null default now()
);

alter table public.guest_logs enable row level security;

drop policy if exists admin_all         on public.guest_logs;
drop policy if exists shared_guest_logs on public.guest_logs;

create policy admin_all on public.guest_logs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy shared_guest_logs on public.guest_logs
  for select to authenticated using (
    exists (
      select 1 from public.guest_days g
      where g.id = guest_logs.guest_id
        and public.family_can_see(g.visible_to_parents, g.audience_family_ids)
    )
  );

-- ----------------------------- 4. guest_private -----------------------------
-- No family policy, on purpose. Do not add one.

create table if not exists public.guest_private (
  guest_id        text          primary key references public.guest_days(id) on delete cascade,
  allergies       text          not null default '',
  emergency_name  text          not null default '',
  emergency_phone text          not null default '',
  private_note    text          not null default '',
  -- Same shape as daily_logs.incident (0017). NULL = nothing happened.
  incident        jsonb,
  -- NULL = no price typed yet, which is not the same as 0.
  amount          numeric(10,2) check (amount >= 0),
  paid_on         date,
  paid_method     text          not null default '',
  constraint guest_private_paid_needs_amount_ck check (paid_on is null or amount is not null)
);

alter table public.guest_private enable row level security;

drop policy if exists admin_all on public.guest_private;
create policy admin_all on public.guest_private
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --------------------------- 5. guest_corrections ---------------------------
-- No family policy, on purpose (owner request 2026-12-17, see 0031).

create table if not exists public.guest_corrections (
  id              text        primary key,
  guest_id        text        not null references public.guest_days(id) on delete cascade,
  before_date     date        not null,
  before_in       time        not null,
  before_out      time,
  after_date      date        not null,
  after_in        time        not null,
  after_out       time,
  reason          text        not null default '',
  corrected_at    timestamptz not null default now(),
  corrected_by_id uuid        references public.profiles(id) on delete set null
);

create index if not exists guest_corrections_guest_idx on public.guest_corrections (guest_id);

alter table public.guest_corrections enable row level security;

drop policy if exists admin_all on public.guest_corrections;
create policy admin_all on public.guest_corrections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.guest_days, public.guest_logs, public.guest_private, public.guest_corrections from anon;
grant select, insert, update, delete
  on public.guest_days, public.guest_logs, public.guest_private, public.guest_corrections
  to authenticated;

-- ------------------------------ 6. save_guest -------------------------------
-- p_expected_version: NULL adds a new guest; otherwise the version the editor
--   read. If the entry has moved on, nothing is saved ('guest_changed').
-- p_guest:   { name, date, checkIn, checkOut|null, note, visible, audience|null }
-- p_private: { allergies, emergencyName, emergencyPhone, privateNote,
--              amount|null, paidOn|null, paidMethod }, or NULL to leave it be.
-- p_reason:  her private reason for a time change.
-- Returns the new version.
--
-- Checking a guest out for the first time is not a correction unless she gives
-- a reason; any other change to the date or a recorded time is.

create or replace function public.save_guest(
  p_id               text,
  p_expected_version integer,
  p_guest            jsonb,
  p_private          jsonb,
  p_reason           text
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  today      date    := (now() at time zone 'America/New_York')::date;
  pattern    constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  reason     text    := btrim(coalesce(p_reason, ''));
  g_date     date    := (p_guest->>'date')::date;
  g_in       time;
  g_out      time;
  g_visible  boolean := coalesce((p_guest->>'visible')::boolean, false);
  g_audience text[]  := null;
  old        public.guest_days%rowtype;
  moved      boolean := false;
  widened    boolean := false;
begin
  -- `is not true`, so a NULL answer (no signed-in user) is refused too.
  if public.is_admin() is not true then
    raise exception 'save_guest: only the owner can save a guest';
  end if;
  if g_date is null then
    raise exception 'save_guest: a guest needs a date';
  end if;
  if g_date > today then
    raise exception 'save_guest: % is in the future', g_date;
  end if;
  if coalesce(p_guest->>'checkIn', '') !~ pattern
     or (p_guest->>'checkOut' is not null and p_guest->>'checkOut' !~ pattern) then
    raise exception 'save_guest: times are HH:mm';
  end if;
  g_in  := (p_guest->>'checkIn')::time;
  g_out := (p_guest->>'checkOut')::time;

  -- The audience is kept only while the entry is shared.
  if g_visible and jsonb_typeof(p_guest->'audience') = 'array' then
    select coalesce(array_agg(distinct a.id), '{}') into g_audience
      from jsonb_array_elements_text(p_guest->'audience') as a(id)
      join public.families f on f.id = a.id;
    -- Never quietly turned into "every family".
    if cardinality(g_audience) = 0 then
      raise exception 'save_guest: choose at least one family';
    end if;
  end if;

  if p_expected_version is null then
    insert into public.guest_days
      (id, name, date, check_in, check_out, note, visible_to_parents, audience_family_ids, shared_at)
    values
      (p_id, btrim(coalesce(p_guest->>'name', '')), g_date, g_in, g_out, coalesce(p_guest->>'note', ''),
       g_visible, g_audience, case when g_visible then now() end);
    insert into public.guest_private (guest_id) values (p_id);
  else
    select * into old from public.guest_days g where g.id = p_id for update;
    if not found or old.version <> p_expected_version then
      raise exception 'guest_changed';
    end if;

    moved := old.date <> g_date
          or old.check_in <> g_in
          or (old.check_out is not null and old.check_out is distinct from g_out)
          or (old.check_out is null and g_out is not null and reason <> '');
    if reason <> '' and not moved then
      raise exception 'save_guest: a reason is kept with a time change, and no time changed';
    end if;

    -- Did any family gain access it did not have?
    select exists (
      select 1 from public.families f
       where g_visible
         and (g_audience is null or f.id = any (g_audience))
         and not (old.visible_to_parents
                  and (old.audience_family_ids is null or f.id = any (old.audience_family_ids)))
    ) into widened;

    update public.guest_days g
       set name                = btrim(coalesce(p_guest->>'name', '')),
           date                = g_date,
           check_in            = g_in,
           check_out           = g_out,
           note                = coalesce(p_guest->>'note', ''),
           visible_to_parents  = g_visible,
           audience_family_ids = g_audience,
           shared_at           = case when widened then now() else g.shared_at end,
           version             = g.version + 1
     where g.id = p_id;

    if moved then
      insert into public.guest_corrections
        (id, guest_id, before_date, before_in, before_out, after_date, after_in, after_out, reason, corrected_by_id)
      values
        ('gco_' || gen_random_uuid()::text, p_id, old.date, old.check_in, old.check_out,
         g_date, g_in, g_out, reason, auth.uid());
    end if;
  end if;

  if p_private is not null then
    update public.guest_private p
       set allergies       = coalesce(p_private->>'allergies', ''),
           emergency_name  = coalesce(p_private->>'emergencyName', ''),
           emergency_phone = coalesce(p_private->>'emergencyPhone', ''),
           private_note    = coalesce(p_private->>'privateNote', ''),
           amount          = (p_private->>'amount')::numeric,
           paid_on         = (p_private->>'paidOn')::date,
           paid_method     = coalesce(p_private->>'paidMethod', '')
     where p.guest_id = p_id;
  end if;

  return coalesce(p_expected_version, 0) + 1;
end;
$$;

revoke execute on function public.save_guest(text, integer, jsonb, jsonb, text) from public, anon;
grant  execute on function public.save_guest(text, integer, jsonb, jsonb, text) to authenticated;

-- ---------------------------- 7. save_guest_log -----------------------------
-- p_log: { meals, naps, potty, mood, activities[], notes, attachments[], author },
--   or NULL when only an incident was written: families then see no log at all.
-- p_incident: the incident, or NULL for none. It goes to guest_private, so a
--   family never receives it or learns there was one.

create or replace function public.save_guest_log(p_guest_id text, p_log jsonb, p_incident jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  acts text[];
begin
  if public.is_admin() is not true then
    raise exception 'save_guest_log: only the owner can write a guest log';
  end if;
  if not exists (select 1 from public.guest_days g where g.id = p_guest_id) then
    raise exception 'save_guest_log: that guest is no longer on file';
  end if;

  if p_log is null or jsonb_typeof(p_log) = 'null' then
    delete from public.guest_logs l where l.guest_id = p_guest_id;
  else
    select coalesce(array_agg(a.value order by a.ordinality), '{}') into acts
      from jsonb_array_elements_text(coalesce(p_log->'activities', '[]'::jsonb)) with ordinality as a;

    insert into public.guest_logs as l
      (guest_id, meals, naps, potty, mood, activities, notes, attachments, author)
    values
      (p_guest_id, coalesce(p_log->>'meals', ''), coalesce(p_log->>'naps', ''), coalesce(p_log->>'potty', ''),
       coalesce(p_log->>'mood', ''), acts, coalesce(p_log->>'notes', ''),
       coalesce(p_log->'attachments', '[]'::jsonb), coalesce(p_log->>'author', ''))
    on conflict (guest_id) do update
      set meals = excluded.meals, naps = excluded.naps, potty = excluded.potty, mood = excluded.mood,
          activities = excluded.activities, notes = excluded.notes, attachments = excluded.attachments;
  end if;

  update public.guest_private p
     set incident = case when jsonb_typeof(p_incident) = 'object' then p_incident end
   where p.guest_id = p_guest_id;
end;
$$;

revoke execute on function public.save_guest_log(text, jsonb, jsonb) from public, anon;
grant  execute on function public.save_guest_log(text, jsonb, jsonb) to authenticated;

-- ----------------------------- 8. photo access ------------------------------
-- Like daily_log_attachment_read (0016): a file is readable only while it is
-- listed on a log this family can see. Hide the entry and the access goes.

drop policy if exists guest_log_attachment_read on storage.objects;

create policy guest_log_attachment_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and name like 'admin/%'
    and exists (
      select 1
      from public.guest_logs l
      join public.guest_days g on g.id = l.guest_id
      where public.family_can_see(g.visible_to_parents, g.audience_family_ids)
        and l.attachments @> jsonb_build_array(jsonb_build_object('storagePath', storage.objects.name))
    )
  );

-- ------------------------- 9. section_views marker --------------------------

alter table public.section_views drop constraint if exists section_views_section_check;

alter table public.section_views
  add constraint section_views_section_check
  check (section in ('documents', 'messages', 'daily_reports', 'inquiries', 'schedule_changes', 'ro_guide', 'attendance_corrections', 'guests'));

-- --------------------------- 10. realtime delivery --------------------------
-- Only the two shareable tables. guest_private and guest_corrections stay out:
-- realtime does not run row security on DELETE events (see 0031).

do $$
declare
  tbl text;
begin
  foreach tbl in array array['guest_days', 'guest_logs'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
