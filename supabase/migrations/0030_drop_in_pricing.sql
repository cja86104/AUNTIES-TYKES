-- ============================================================================
-- 0030 — A price on each booked drop-in day, billed exactly once.
--
-- Drop-in prices change, so the owner types the price when she books the day.
-- A booked day is the existing one-day change (child_schedule_changes), so the
-- roster, calendar, parent portal and Ro already read it; this adds:
--
-- 1. drop_in_amount — the price she typed. NULL for every non-drop-in change.
--    Which statuses need one is checked in the app (src/lib/dropIn.ts) and by
--    Ro; here it only has to be a non-negative amount.
-- 2. billed_invoice_id — the invoice that billed this day. Deleting that
--    invoice sets it back to NULL, so the day can be billed again.
-- 3. invoices_mark_drop_ins_billed — invoice line items may carry "changeId".
--    When an invoice is inserted, the days it names are marked billed in the
--    SAME transaction, so an invoice can never be saved with its days left
--    unbilled (or the reverse), whether the console or Ro created it. A day
--    that is already billed, or that belongs to another family's child, fails
--    the whole insert.
-- 4. child_schedule_changes_billed_guard — a billed day cannot be edited or
--    removed, so the price under an issued invoice never changes. Only
--    billed_invoice_id itself may change (set by 3, cleared by the foreign
--    key). A removal cascading from a deleted child is let through.
--
-- Idempotent: safe to run more than once. Run AFTER 0029 and BEFORE deploying
-- the app code that writes these columns.
-- ============================================================================

alter table public.child_schedule_changes
  add column if not exists drop_in_amount numeric(10,2);

alter table public.child_schedule_changes
  add column if not exists billed_invoice_id text references public.invoices(id) on delete set null;

alter table public.child_schedule_changes drop constraint if exists child_schedule_changes_drop_in_amount_ck;
alter table public.child_schedule_changes
  add constraint child_schedule_changes_drop_in_amount_ck
  check (drop_in_amount is null or drop_in_amount >= 0);

create index if not exists child_schedule_changes_billed_idx
  on public.child_schedule_changes (billed_invoice_id);

-- --------------------------- 3. mark days billed ----------------------------

create or replace function public.mark_drop_ins_billed()
returns trigger
language plpgsql
as $$
declare
  wanted text[];
  marked integer;
begin
  select coalesce(array_agg(distinct item->>'changeId'), '{}')
    into wanted
    from jsonb_array_elements(new.line_items) as item
   where item ? 'changeId' and coalesce(item->>'changeId', '') <> '';

  if cardinality(wanted) = 0 then
    return new;
  end if;

  update public.child_schedule_changes csc
     set billed_invoice_id = new.id
    from public.children c
   where csc.id = any(wanted)
     and c.id = csc.child_id
     and c.family_id = new.family_id
     and csc.billed_invoice_id is null
     and csc.drop_in_amount is not null;
  get diagnostics marked = row_count;

  if marked <> cardinality(wanted) then
    raise exception 'A drop-in day on this invoice is already billed, not priced, or not this family''s. Nothing was saved — prefill again.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists invoices_mark_drop_ins_billed on public.invoices;
create trigger invoices_mark_drop_ins_billed
  after insert on public.invoices
  for each row execute function public.mark_drop_ins_billed();

-- ---------------------------- 4. billed guard -------------------------------

create or replace function public.guard_billed_drop_in()
returns trigger
language plpgsql
as $$
begin
  if old.billed_invoice_id is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    -- A child being deleted takes its days with it; nothing to protect.
    if not exists (select 1 from public.children c where c.id = old.child_id) then
      return old;
    end if;
    raise exception 'That drop-in day is already on an invoice (%). Delete that invoice first to change it.', old.billed_invoice_id
      using errcode = 'P0001';
  end if;

  if new.child_id is distinct from old.child_id
     or new.date is distinct from old.date
     or new.blocks is distinct from old.blocks
     or new.drop_in_amount is distinct from old.drop_in_amount then
    raise exception 'That drop-in day is already on an invoice (%). Delete that invoice first to change it.', old.billed_invoice_id
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists child_schedule_changes_billed_guard on public.child_schedule_changes;
create trigger child_schedule_changes_billed_guard
  before update or delete on public.child_schedule_changes
  for each row execute function public.guard_billed_drop_in();
