-- ============================================================================
-- 0033 — Guest saves, hardened after an independent review (2026-12-29).
--
--   1. save_guest       refuses a shared guest whose audience is missing or
--                       malformed. 0032 read that as every family. (No caller
--                       sends one; this is the second line of defence.)
--   2. save_guest_log   takes a fourth argument, what the writer was looking at,
--                       and compares it under a lock: the log, the incident and
--                       who can see the guest. If any has changed, nothing is
--                       saved. So a stale form or an old Ro card can never erase
--                       an incident, or post to a family a log that was written
--                       as "only me". The three-argument version is dropped so
--                       nothing can skip the check.
--   3. guest_private    joins the realtime feed, so an incident or a price saved
--                       elsewhere refreshes a console that is already open.
--                       Realtime runs row security on inserts and updates, and
--                       families have no policy here, so they are sent nothing.
--                       A delete carries only the guest's random id, which the
--                       delete of guest_days itself already carries.
--   4. guest_days       deleting a guest also clears that guest's details out of
--                       Ro's activity log. What Ro did, when, and how it ended
--                       stay; the child's name, allergies, contacts, notes and
--                       price do not.
--
-- No existing row or policy changes. Idempotent: safe to run more than once.
-- RUN THIS BEFORE deploying the app code: guest logs call the new
-- save_guest_log. Everything else in the app works with or without it.
-- ============================================================================

-- ------------------------------ 1. save_guest -------------------------------
-- As in 0032, plus the audience check.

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

  -- Sharing with everyone must be said, never fallen into: a shared entry whose
  -- audience is missing or malformed is refused, not read as "every family".
  if g_visible and coalesce(jsonb_typeof(p_guest->'audience'), 'missing') not in ('null', 'array') then
    raise exception 'save_guest: say who can see this guest';
  end if;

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

-- ---------------------------- 2. save_guest_log -----------------------------
-- p_log, p_incident: as in 0032.
-- p_expected: { log: {meals, naps, potty, mood, activities, notes, attachments}
--               | null, incident: {...} | null, visible, audience: [...] | null }
--   as the writer read it. Compared as jsonb, so key order does not matter.
-- Raises guest_log_changed or guest_sharing_changed, having saved nothing.

drop function if exists public.save_guest_log(text, jsonb, jsonb);

create or replace function public.save_guest_log(
  p_guest_id text,
  p_log      jsonb,
  p_incident jsonb,
  p_expected jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  acts        text[];
  day         public.guest_days%rowtype;
  on_log      jsonb;
  on_incident jsonb;
begin
  if public.is_admin() is not true then
    raise exception 'save_guest_log: only the owner can write a guest log';
  end if;

  -- The guest's row is the lock: one log save, or guest save, at a time.
  select * into day from public.guest_days g where g.id = p_guest_id for update;
  if not found then
    raise exception 'save_guest_log: that guest is no longer on file';
  end if;

  if p_expected is null or not (p_expected ?& array['log', 'incident', 'visible', 'audience']) then
    raise exception 'save_guest_log: say what the log was written from';
  end if;

  select jsonb_build_object('meals', l.meals, 'naps', l.naps, 'potty', l.potty, 'mood', l.mood,
                            'activities', to_jsonb(l.activities), 'notes', l.notes, 'attachments', l.attachments)
    into on_log
    from public.guest_logs l where l.guest_id = p_guest_id;
  select p.incident into on_incident from public.guest_private p where p.guest_id = p_guest_id;

  if coalesce(on_log, 'null'::jsonb) is distinct from p_expected->'log'
     or coalesce(on_incident, 'null'::jsonb) is distinct from p_expected->'incident' then
    raise exception 'guest_log_changed';
  end if;
  if to_jsonb(day.visible_to_parents) is distinct from p_expected->'visible'
     or coalesce(to_jsonb(day.audience_family_ids), 'null'::jsonb) is distinct from p_expected->'audience' then
    raise exception 'guest_sharing_changed';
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

revoke execute on function public.save_guest_log(text, jsonb, jsonb, jsonb) from public, anon;
grant  execute on function public.save_guest_log(text, jsonb, jsonb, jsonb) to authenticated;

-- --------------------------- 3. realtime delivery ---------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'guest_private'
  ) then
    alter publication supabase_realtime add table public.guest_private;
  end if;
end $$;

-- ---------------------- 4. a deleted guest leaves no details -----------------
-- Runs as whoever deletes, who is the owner: nobody else can. The words she
-- used go too, because she may have said the allergy or the phone number in them.

create or replace function public.forget_guest_in_ai_log()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.ai_audit_log a
     set arguments   = jsonb_build_object('guestDeleted', true),
         instruction = '',
         child_label = ''
   where a.tool in ('guest.save', 'guest.log.write', 'guest.delete')
     and old.id in (a.arguments->>'id', a.arguments->>'guestId');
  return old;
end;
$$;

revoke execute on function public.forget_guest_in_ai_log() from public, anon;

drop trigger if exists guest_days_forget on public.guest_days;
create trigger guest_days_forget
  after delete on public.guest_days
  for each row execute function public.forget_guest_in_ai_log();
